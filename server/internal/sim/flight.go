package sim

import (
	"math"

	"classroom-arena/server/internal/config"
)

// Quat 为 [x, y, z, w] 旋转四元数（右手系，单位四元数）。
type Quat = [4]float64

type FlightBody struct {
	Position        Vec3
	Orientation     Quat
	AngularVelocity Vec3
	Velocity        Vec3
	Speed           float64
	Throttle        float64
	Parked          bool
}

type InputCommand struct {
	Throttle float64
	Pitch    float64
	Yaw      float64
	Roll     float64
	Fire     bool
}

type CollisionResult struct {
	Position Vec3
	Normal   Vec3
	Hit      bool
}

const (
	gravity            = 9.81
	gravitySpeedFactor = 1.2
	stallBlend         = 2.0
	levelAssist        = 1.6
	maxPitchAngle      = 1.15
	autoTrimPitch      = 1.0

	launchPitch      = 0.28
	launchSpeedRatio = 0.8
	alignRate        = 5.0
	rateDamping      = 4.5
)

/* ------------------------------ 四元数 ------------------------------ */

func QuatNormalize(q Quat) Quat {
	length := math.Sqrt(q[0]*q[0] + q[1]*q[1] + q[2]*q[2] + q[3]*q[3])
	if length < 1e-12 {
		return Quat{0, 0, 0, 1}
	}
	return Quat{q[0] / length, q[1] / length, q[2] / length, q[3] / length}
}

func QuatMultiply(a, b Quat) Quat {
	ax, ay, az, aw := a[0], a[1], a[2], a[3]
	bx, by, bz, bw := b[0], b[1], b[2], b[3]
	return Quat{
		aw*bx + ax*bw + ay*bz - az*by,
		aw*by - ax*bz + ay*bw + az*bx,
		aw*bz + ax*by - ay*bx + az*bw,
		aw*bw - ax*bx - ay*by - az*bz,
	}
}

func QuatRotateVec(q Quat, v Vec3) Vec3 {
	x, y, z, w := q[0], q[1], q[2], q[3]
	tx := 2 * (y*v[2] - z*v[1])
	ty := 2 * (z*v[0] - x*v[2])
	tz := 2 * (x*v[1] - y*v[0])
	return Vec3{
		v[0] + w*tx + (y*tz - z*ty),
		v[1] + w*ty + (z*tx - x*tz),
		v[2] + w*tz + (x*ty - y*tx),
	}
}

// QuatFromYawPitchRoll 由欧拉角（yaw 绕 +Y、pitch 绕 +X、roll 绕 +Z）构造四元数。
// Babylon 中 rotation.x 为正时机头下俯，与旧的 forwardFromRotation 约定相反，因此取 -pitch。
func QuatFromYawPitchRoll(yaw, pitch, roll float64) Quat {
	hy, hp, hr := yaw/2, -pitch/2, roll/2
	cy, sy := math.Cos(hy), math.Sin(hy)
	cp, sp := math.Cos(hp), math.Sin(hp)
	cr, sr := math.Cos(hr), math.Sin(hr)
	return QuatNormalize(Quat{
		cy*sp*cr + sy*cp*sr,
		sy*cp*cr - cy*sp*sr,
		cy*cp*sr - sy*sp*cr,
		cy*cp*cr + sy*sp*sr,
	})
}

// QuatFromRotation 将旧的欧拉角（yaw, pitch, roll，弧度）转换为四元数。
func QuatFromRotation(rotation Vec3) Quat {
	return QuatFromYawPitchRoll(rotation[0], rotation[1], rotation[2])
}

// QuatIntegrate: q' = normalize(exp(ω·dt) · q)。
func QuatIntegrate(q Quat, omega Vec3, dt float64) Quat {
	wx, wy, wz := omega[0], omega[1], omega[2]
	speed := math.Sqrt(wx*wx + wy*wy + wz*wz)
	if speed < 1e-9 {
		return q
	}
	half := speed * dt / 2
	s := math.Sin(half) / speed
	delta := Quat{wx * s, wy * s, wz * s, math.Cos(half)}
	return QuatNormalize(QuatMultiply(delta, q))
}

func ForwardFromQuat(q Quat) Vec3 {
	return QuatRotateVec(q, Vec3{0, 0, 1})
}

func UpFromQuat(q Quat) Vec3 {
	return QuatRotateVec(q, Vec3{0, 1, 0})
}

func RightFromQuat(q Quat) Vec3 {
	return QuatRotateVec(q, Vec3{1, 0, 0})
}

// RollFromQuat 由姿态计算绕机头轴的滚转角（[-PI, PI]）。
func RollFromQuat(q Quat) float64 {
	right := RightFromQuat(q)
	up := UpFromQuat(q)
	return math.Atan2(right[1], up[1])
}

/* ------------------------------ 飞行模型 ------------------------------ */

// CreateFlightBody 由欧拉角（yaw, pitch, roll 弧度）创建初始飞行状态。
func CreateFlightBody(position, rotation Vec3, parked bool) FlightBody {
	return FlightBody{
		Position:    position,
		Orientation: QuatFromRotation(rotation),
		Parked:      parked,
	}
}

// EuropeAngle 语义与前版一致：rotation = [yaw, pitch, roll]。
func LiftFactor(speed, stallSpeed float64) float64 {
	t := Clamp((speed-(stallSpeed-stallBlend))/stallBlend, 0, 1)
	return t * t * (3 - 2*t)
}

func integrateRate(current, accel, maxRate, dt float64) float64 {
	target := Clamp(current+accel*0.22, -maxRate, maxRate)
	k := Clamp(dt*14, 0, 1)
	return current + (target-current)*k
}

// AdvanceFlight 为三维姿态 + 能量飞行模型，与客户端 packages/shared/src/math.ts 的
// advanceFlight 使用同一套方程；改动必须两端同步。
func AdvanceFlight(body *FlightBody, input InputCommand, plane config.PlaneConfig, dt float64) {
	if body.Parked {
		if input.Throttle <= 0 {
			body.Velocity = Vec3{}
			body.Speed = 0
			body.AngularVelocity = Vec3{}
			body.Throttle = 0
			return
		}
		body.Parked = false
		body.Speed = plane.StallSpeed * 1.5
		f := ForwardFromQuat(body.Orientation)
		body.Velocity = Scale(f, body.Speed)
		// 起飞加速较慢：油门从低值爬升到输入值
		body.Throttle = Clamp(input.Throttle*0.2, 0, 1)
	}

	throttleTarget := Clamp((input.Throttle+1)/2, 0, 1)
	response := math.Max(0.05, plane.ThrottleResponse)
	body.Throttle = Lerp(body.Throttle, throttleTarget, Clamp(dt/response, 0, 1))

	forward := ForwardFromQuat(body.Orientation)
	up := UpFromQuat(body.Orientation)
	right := RightFromQuat(body.Orientation)

	lift := LiftFactor(body.Speed, plane.StallSpeed)
	control := 0.2 + 0.8*lift

	pitchW := Clamp(input.Pitch, -1, 1)
	rollW := Clamp(input.Roll, -1, 1)
	yawW := Clamp(input.Yaw, -1, 1)
	pitchAccel := pitchW * plane.PitchAccel * control
	rollAccel := rollW * plane.RollAccel * control
	yawAccel := yawW * plane.YawAccel * control

	// 俯仰按「抬头为正」取绕 -right 的分量；偏航按「右转为正」取绕 -up 的分量
	omegaRight := -Dot(body.AngularVelocity, right)
	omegaUp := -Dot(body.AngularVelocity, up)
	omegaForward := Dot(body.AngularVelocity, forward)

	// 目标俯仰角：拉起/推杆设置；无输入时为 0（平飞）；失速时额外下压
	fwdNow0 := ForwardFromQuat(body.Orientation)
	pitchTarget := 0.0
	if math.Abs(pitchW) > 0.05 && lift > 0.05 {
		// 低速时可用爬升角更小：按速度比例缩放最大俯仰角
		climbScale := Clamp((body.Speed-plane.StallSpeed*1.2)/(plane.MaxSpeed-plane.StallSpeed), 0, 1)
		pitchTarget = pitchW * maxPitchAngle
		if pitchW > 0 {
			pitchTarget *= climbScale
		}
	}
	if body.Speed < plane.StallSpeed*0.7 {
		pitchTarget -= ((plane.StallSpeed*0.7 - body.Speed) / (plane.StallSpeed * 0.7)) * 0.6
	}
	omegaRightIn := omegaRight + pitchAccel*0.22
	if math.Abs(pitchW) < 0.05 {
		// 自动配平：把实际俯仰角拉回 pitchTarget；低速时叠加起飞抬头
		pitchNow0 := math.Asin(Clamp(fwdNow0[1], -1, 1))
		launch := launchPitch * (1 - Clamp(body.Speed/(plane.MaxSpeed*launchSpeedRatio), 0, 1))
		omegaRightIn = (pitchTarget + launch - pitchNow0) * autoTrimPitch
	} else {
		// 手动拉杆：输入直接产生绕机横轴的角速度
		omegaRightIn = omegaRight + pitchAccel*0.22
	}
	omegaUpIn := omegaUp + yawAccel*0.22
	if math.Abs(yawW) < 0.05 {
		omegaUpIn = 0
	}
	pitchRate := integrateRate(omegaRightIn, 0, plane.PitchRate, dt)
	yawRate := integrateRate(omegaUpIn, 0, plane.YawRate, dt)
	rollRate := integrateRate(omegaForward, rollAccel, plane.RollRate, dt)

	// 自动回正：无滚转输入时，绕机头轴的回转收敛回水平滚转
	if math.Abs(rollW) < 0.05 && lift > 0.2 {
		rollNow := RollFromQuat(body.Orientation)
		rollRate = Lerp(rollRate, -rollNow*plane.RollRate*0.9, Clamp(dt*levelAssist, 0, 1))
	}

	omega := Vec3{
		-right[0]*pitchRate - up[0]*yawRate + forward[0]*rollRate,
		-right[1]*pitchRate - up[1]*yawRate + forward[1]*rollRate,
		-right[2]*pitchRate - up[2]*yawRate + forward[2]*rollRate,
	}
	body.AngularVelocity = omega
	body.Orientation = QuatIntegrate(body.Orientation, omega, dt)

	forwardNow := ForwardFromQuat(body.Orientation)
	targetSpeed := Lerp(plane.StallSpeed, plane.MaxSpeed, body.Throttle)
	inertia := math.Max(0.5, plane.Inertia)
	speedAccel := (targetSpeed - body.Speed) * plane.Thrust / inertia
	gravityTerm := -forwardNow[1] * gravity * gravitySpeedFactor
	stallDrag := 0.0
	if body.Speed < plane.StallSpeed {
		stallDrag = (plane.StallSpeed - body.Speed) * 1.5
	}
	nextSpeed := body.Speed + (speedAccel+gravityTerm-stallDrag)*dt
	body.Speed = Clamp(nextSpeed, 0, plane.MaxSpeed*1.6)

	// 速度方向向机头方向对齐（侧滑阻尼）；速度标量取速度向量长度，保持能量一致
	speedVec := Vec3{forwardNow[0] * body.Speed, forwardNow[1] * body.Speed, forwardNow[2] * body.Speed}
	align := Clamp(dt*alignRate, 0, 1)
	body.Velocity = Vec3{
		Lerp(body.Velocity[0], speedVec[0], align),
		Lerp(body.Velocity[1], speedVec[1], align),
		Lerp(body.Velocity[2], speedVec[2], align),
	}
	body.Speed = Length(body.Velocity)
	body.Position = Add(body.Position, Scale(body.Velocity, dt))
}

func ResolveSphereAabb(position Vec3, radius float64, box Aabb) CollisionResult {
	closest := Vec3{
		Clamp(position[0], box.Min[0], box.Max[0]),
		Clamp(position[1], box.Min[1], box.Max[1]),
		Clamp(position[2], box.Min[2], box.Max[2]),
	}
	delta := Sub(position, closest)
	distanceSq := Dot(delta, delta)
	if distanceSq > radius*radius {
		return CollisionResult{Position: position}
	}
	if distanceSq > 1e-8 {
		distance := math.Sqrt(distanceSq)
		normal := Scale(delta, 1/distance)
		return CollisionResult{
			Position: Add(position, Scale(normal, radius-distance)),
			Normal:   normal,
			Hit:      true,
		}
	}
	faces := []struct {
		distance float64
		normal   Vec3
	}{
		{position[0] - box.Min[0], Vec3{-1, 0, 0}},
		{box.Max[0] - position[0], Vec3{1, 0, 0}},
		{position[1] - box.Min[1], Vec3{0, -1, 0}},
		{box.Max[1] - position[1], Vec3{0, 1, 0}},
		{position[2] - box.Min[2], Vec3{0, 0, -1}},
		{box.Max[2] - position[2], Vec3{0, 0, 1}},
	}
	nearest := faces[0]
	for _, face := range faces[1:] {
		if face.distance < nearest.distance {
			nearest = face
		}
	}
	return CollisionResult{
		Position: Add(position, Scale(nearest.normal, nearest.distance+radius)),
		Normal:   nearest.normal,
		Hit:      true,
	}
}

func ClampToWorld(position Vec3, radius float64, g config.GameData) CollisionResult {
	result := CollisionResult{Position: position}
	minX := -g.Campus.Width/2 + radius
	maxX := g.Campus.Width/2 - radius
	minZ := -g.Campus.Depth/2 + radius
	maxZ := g.Campus.Depth/2 - radius
	minY := g.MinFlightHeight
	maxY := g.Campus.Height - radius
	if result.Position[0] < minX {
		result.Position[0], result.Normal, result.Hit = minX, Vec3{1, 0, 0}, true
	} else if result.Position[0] > maxX {
		result.Position[0], result.Normal, result.Hit = maxX, Vec3{-1, 0, 0}, true
	}
	if result.Position[1] < minY {
		result.Position[1], result.Normal, result.Hit = minY, Vec3{0, 1, 0}, true
	} else if result.Position[1] > maxY {
		result.Position[1], result.Normal, result.Hit = maxY, Vec3{0, -1, 0}, true
	}
	if result.Position[2] < minZ {
		result.Position[2], result.Normal, result.Hit = minZ, Vec3{0, 0, 1}, true
	} else if result.Position[2] > maxZ {
		result.Position[2], result.Normal, result.Hit = maxZ, Vec3{0, 0, -1}, true
	}
	return result
}

func ResolveDeskCollisions(body *FlightBody, radius float64, g config.GameData, index *SpatialIndex) bool {
	collided := false
	for _, desk := range g.DeskColliders {
		result := ResolveSphereAabb(body.Position, radius, desk)
		if !result.Hit {
			continue
		}
		body.Position = result.Position
		body.Speed *= 0.82
		collided = true
	}
	nearby := index.Query(body.Position, radius+1.5)
	for _, box := range nearby {
		result := ResolveSphereAabb(body.Position, radius, box)
		if !result.Hit {
			continue
		}
		body.Position = result.Position
		collided = true
	}
	return collided
}

func BulletHitsWorld(position Vec3, g config.GameData) bool {
	return position[0] < -g.Campus.Width/2 || position[0] > g.Campus.Width/2 ||
		position[1] < 0 || position[1] > g.Campus.Height ||
		position[2] < -g.Campus.Depth/2 || position[2] > g.Campus.Depth/2
}
