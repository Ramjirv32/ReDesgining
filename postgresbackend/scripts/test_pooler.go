package main

import (
	"context"
	"fmt"
	"net"
	"os"

	"github.com/jackc/pgx/v5"
)

func main() {
	// Use username with tenant suffix: postgres.lhturytwhisvxekwbogt and port 6543
	dsn := "postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@db.lhturytwhisvxekwbogt.supabase.co:6543/postgres?sslmode=require"

	connConfig, err := pgx.ParseConfig(dsn)
	if err != nil {
		fmt.Printf("Failed to parse config: %v\n", err)
		os.Exit(1)
	}

	// Pooler IPv4 addresses for Singapore / Mumbai (aws-1)
	poolerIPs := []string{
		"54.179.210.0",   // aws-1-ap-southeast-1 pooler
		"3.109.171.244",  // aws-1-ap-south-1 pooler
	}

	for _, ip := range poolerIPs {
		fmt.Printf("\n--- Testing IP: %s ---\n", ip)
		connConfig.DialFunc = func(ctx context.Context, network, addr string) (net.Conn, error) {
			_, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			targetAddr := net.JoinHostPort(ip, port)
			fmt.Printf("Dialing targetAddr: %s for host: %s\n", targetAddr, addr)
			dialer := &net.Dialer{}
			return dialer.DialContext(ctx, network, targetAddr)
		}

		conn, err := pgx.ConnectConfig(context.Background(), connConfig)
		if err != nil {
			fmt.Printf("Failed to connect via %s: %v\n", ip, err)
		} else {
			fmt.Printf("SUCCESSfully connected to database via %s!\n", ip)
			var val int
			err = conn.QueryRow(context.Background(), "SELECT 1").Scan(&val)
			if err != nil {
				fmt.Printf("Query failed: %v\n", err)
			} else {
				fmt.Printf("Query response: %d\n", val)
			}
			conn.Close(context.Background())
			break
		}
	}
}
