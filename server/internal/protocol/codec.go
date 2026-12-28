package protocol

import (
	"encoding/json"
	"fmt"
	"math"
)

const MaxMessageBytes = 4096

func Decode(data []byte) (map[string]any, error) {
	if len(data) == 0 || len(data) > MaxMessageBytes {
		return nil, fmt.Errorf("invalid message length %d", len(data))
	}
	var message map[string]any
	if err := json.Unmarshal(data, &message); err != nil {
		return nil, err
	}
	kind, ok := message["type"].(string)
	if !ok || kind == "" {
		return nil, fmt.Errorf("missing message type")
	}
	return message, nil
}

func Encode(message any) ([]byte, error) {
	return json.Marshal(message)
}

func ValidateInput(input InputCommand) error {
	if math.IsNaN(input.Throttle) || math.IsNaN(input.Pitch) || math.IsNaN(input.Yaw) || math.IsNaN(input.Roll) {
		return fmt.Errorf("NaN in input")
	}
	if input.Throttle < -1 || input.Throttle > 1 ||
		input.Pitch < -1 || input.Pitch > 1 ||
		input.Yaw < -1 || input.Yaw > 1 ||
		input.Roll < -1 || input.Roll > 1 {
		return fmt.Errorf("input out of range")
	}
	return nil
}

func Clamp(value, min, max float64) float64 {
	return math.Min(max, math.Max(min, value))
}
