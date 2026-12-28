package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"classroom-arena/server/internal/config"
	"classroom-arena/server/internal/observability"
	"classroom-arena/server/internal/rooms"
	"classroom-arena/server/internal/ws"
)

func main() {
	data, err := config.Load()
	if err != nil {
		log.Fatalf("load game data: %v", err)
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "60000"
	}

	manager := rooms.NewManager(data)
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	})
	mux.HandleFunc("/metrics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4")
		_, _ = w.Write([]byte(observability.Text()))
	})
	mux.HandleFunc("/ws", ws.Handler(manager))

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		log.Printf("babylon-arena server listening on :%s (tick=%d)", port, data.TickRate)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("serve: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = server.Shutdown(ctx)
}
