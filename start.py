#!/usr/bin/env python3
"""
Script to start the entire development environment:
- Docker Compose (Backend container + PostgreSQL)
- Frontend HTTP Server (port 8080)
"""

import os
import subprocess
import sys
import time
import signal

def run_command(cmd, name, cwd=None):
    """Run command in a subprocess"""
    print(f"\n{'='*60}")
    print(f"🚀 Starting: {name}")
    print(f"{'='*60}\n")
    return subprocess.Popen(
        cmd,
        cwd=cwd,
        env={**os.environ}
    )

def main():
    workspace_root = os.path.dirname(os.path.abspath(__file__))
    backend_path = os.path.join(workspace_root, "backend")
    database_path = os.path.join(workspace_root, "database")
    
    processes = []
    
    try:
        # Step 1: Start Docker Compose (DB + Backend)
        docker_process = run_command(
            ["docker-compose", "up"],
            "Docker Compose (PostgreSQL + Backend)",
            cwd=database_path
        )
        processes.append(("Docker Compose", docker_process))
        
        # Wait for services to be ready
        print("\n⏳ Waiting for services to start (20 seconds)...")
        time.sleep(20)
        
        # Step 2: Start Frontend
        frontend_process = run_command(
            [sys.executable, "-m", "http.server", "8080"],
            "Frontend (HTTP Server on port 8080)",
            cwd=workspace_root
        )
        processes.append(("Frontend", frontend_process))
        
        print("\n" + "="*60)
        print("✅ All services started!")
        print("="*60)
        print("\n📋 Services running:")
        print("   - Frontend: http://localhost:8080")
        print("   - Backend: http://localhost:8001")
        print("   - Database: localhost:8000")
        print("\n📖 API Docs: http://localhost:8001/docs")
        print("\n⚠️  Press Ctrl+C to stop all services\n")
        
        # Keep processes running
        for name, process in processes:
            process.wait()
            
    except KeyboardInterrupt:
        print("\n\n🛑 Stopping all services...")
        for name, process in processes:
            try:
                process.terminate()
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
            print(f"   ✓ {name} stopped")
        print("\n✅ All services stopped")
        
    except Exception as e:
        print(f"\n❌ Error: {e}")
        for name, process in processes:
            try:
                process.kill()
            except:
                pass
        sys.exit(1)

if __name__ == "__main__":
    main()