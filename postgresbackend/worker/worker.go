package worker

import (
	"log"
	"os"
	"strconv"
	"sync"
)

type Task func()

var (
	taskQueue chan Task
	once      sync.Once
)

func Init(workerCount int, queueSize int) {
	once.Do(func() {
		if envWorkers := os.Getenv("WORKER_POOL_SIZE"); envWorkers != "" {
			if w, err := strconv.Atoi(envWorkers); err == nil && w > 0 {
				workerCount = w
			}
		}
		if envQueue := os.Getenv("WORKER_QUEUE_SIZE"); envQueue != "" {
			if q, err := strconv.Atoi(envQueue); err == nil && q > 0 {
				queueSize = q
			}
		}
		if workerCount <= 0 {
			workerCount = 50
		}
		if queueSize <= 0 {
			queueSize = 10000
		}
		taskQueue = make(chan Task, queueSize)
		for i := 0; i < workerCount; i++ {
			go worker(i)
		}
		log.Printf("Worker pool started with %d workers and queue size %d", workerCount, queueSize)
	})
}

func Shutdown() {
	if taskQueue != nil {
		close(taskQueue)
		log.Println("Worker pool shutting down...")
	}
}

func Submit(task Task) {
	if taskQueue == nil {
		log.Println("Worker pool not initialized, executing task asynchronously in goroutine")
		go task()
		return
	}

	select {
	case taskQueue <- task:
	default:
		log.Println("Worker pool queue is full, offloading task to async goroutine to avoid blocking caller")
		go task()
	}
}

func worker(id int) {
	for task := range taskQueue {
		executeTask(id, task)
	}
}

func executeTask(workerID int, task Task) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("Worker %d: task panicked: %v", workerID, r)
		}
	}()
	task()
}
