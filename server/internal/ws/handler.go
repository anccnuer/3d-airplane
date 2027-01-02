package ws

import (
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"

	"classroom-arena/server/internal/protocol"
	"classroom-arena/server/internal/rooms"
)

type Conn struct {
	socket *websocket.Conn
	send   chan []byte
	once   sync.Once
}

func (c *Conn) ID() string {
	return c.socket.RemoteAddr().String()
}

func (c *Conn) Send(payload []byte) error {
	select {
	case c.send <- payload:
		return nil
	default:
		return websocket.ErrCloseSent
	}
}

// Close 关闭发送通道并触发写循环退出；用 once 避免重复 close 造成 panic。
func (c *Conn) Close() {
	c.once.Do(func() { close(c.send) })
}

func (c *Conn) writePump() {
	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case payload, ok := <-c.send:
			if !ok {
				_ = c.socket.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			_ = c.socket.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := c.socket.WriteMessage(websocket.TextMessage, payload); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.socket.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := c.socket.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 8192,
	CheckOrigin:     func(r *http.Request) bool { return true },
}

func Handler(manager *rooms.Manager) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		socket, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		conn := &Conn{socket: socket, send: make(chan []byte, 128)}
		go conn.writePump()
		defer func() {
			manager.DropClient(conn)
			conn.Close()
			_ = socket.Close()
		}()

		socket.SetReadLimit(protocol.MaxMessageBytes)
		_ = socket.SetReadDeadline(time.Now().Add(60 * time.Second))
		socket.SetPongHandler(func(string) error {
			_ = socket.SetReadDeadline(time.Now().Add(60 * time.Second))
			return nil
		})

		var session *rooms.Session
		for {
			_, data, err := socket.ReadMessage()
			if err != nil {
				return
			}
			message, err := protocol.Decode(data)
			if err != nil {
				manager.SendError(conn, "invalid message")
				continue
			}
			kind, _ := message["type"].(string)
			switch kind {
			case "hello":
				session = manager.Welcome(conn)
				manager.SetName(session, asString(message["name"]))
			case "reconnect":
				attached, ok := manager.Reconnect(conn, asString(message["token"]))
				if ok {
					session = attached
				} else {
					// 旧 token 已失效：回「重连失败」后客户端会改用 hello 重新建会话
					manager.SendError(conn, "重连失败")
				}
			case "create_room":
				if session != nil {
					_, _ = manager.CreateRoom(session, asString(message["roomName"]))
				}
			case "join_room":
				if session != nil {
					if err := manager.JoinRoom(session, asString(message["code"])); err != nil {
						manager.SendError(conn, err.Error())
					}
				}
			case "list_rooms":
				manager.SendRoomList(conn)
			case "set_name":
				if session != nil {
					manager.SetName(session, asString(message["name"]))
				}
			case "set_plane":
				if session != nil {
					if err := manager.SetPlane(session, asString(message["planeId"])); err != nil {
						manager.SendError(conn, err.Error())
					}
				}
			case "set_ready":
				if session != nil {
					manager.SetReady(session, asBool(message["ready"]))
				}
			case "rematch":
				if session != nil {
					manager.Rematch(session)
				}
			case "leave_room":
				if session != nil {
					manager.Leave(session)
				}
			case "input":
				if session != nil {
					input := protocol.InputCommand{
						Type: kind, Seq: asInt64(message["seq"]), Tick: asInt64(message["tick"]),
						Throttle: asFloat(message["throttle"]), Pitch: asFloat(message["pitch"]),
						Yaw: asFloat(message["yaw"]), Roll: asFloat(message["roll"]),
						Fire: asBool(message["fire"]),
					}
					if err := protocol.ValidateInput(input); err != nil {
						continue
					}
					manager.SetInput(session, input)
				}
			case "ping":
				manager.Ping(conn, asInt64(message["at"]))
			}
		}
	}
}

func asString(value any) string {
	text, _ := value.(string)
	return text
}

func asBool(value any) bool {
	flag, _ := value.(bool)
	return flag
}

func asFloat(value any) float64 {
	number, _ := value.(float64)
	return number
}

func asInt64(value any) int64 {
	number, _ := value.(float64)
	return int64(number)
}
