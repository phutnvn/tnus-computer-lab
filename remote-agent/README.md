# TNUS Remote Computer Control System — Kiến trúc & Triển khai Bảo mật

## 1. Kiến trúc tổng thể (3 lớp)

```text
┌────────────────────────────┐      WebSocket (WSS/WS)       ┌───────────────────────────────┐
│   Admin Web Console        │ ◄───────────────────────────► │  Remote Relay & Signaling     │
│  (js/remote-control.js)    │   Bearer/Admin Token Auth     │  (remote-relay-server.js)     │
│  • Đa phiên & Multi-Wall   │   Zero-Trust Control Grant    │  • Port 3090 (WS + REST API)  │
│  • Fullscreen & Quality    │                               │  • Port 3091 (UDP Discovery)  │
└────────────────────────────┘                               └──────────────┬────────────────┘
                                                                            │ WebSocket (Agent Key)
                                                      ┌─────────────────────┼─────────────────────┐
                                                      ▼                     ▼                     ▼
                                               ┌────────────┐        ┌────────────┐        ┌────────────┐
                                               │ Agent PM1  │        │ Agent PM2  │        │ Agent VP   │
                                               │ (Windows)  │        │ (Windows)  │        │ (Internet) │
                                               └────────────┘        └────────────┘        └────────────┘
```

## 2. Cơ chế Bảo mật (Security by Design)
1. **Phân quyền RBAC trên Web Console**: Chỉ tài khoản `Admin` và `Quản lý phòng máy` mới truy cập được phân hệ **Điều khiển Từ xa**. Sinh viên và Giảng viên bị khóa hoàn toàn.
2. **Xác thực 2 chiều bằng Token**:
   - Admin Console bắt buộc gửi `REMOTE_ADMIN_TOKEN` khi kết nối WebSocket & gọi REST API.
   - Máy trạm Agent bắt buộc gửi `REMOTE_AGENT_KEY` để đăng ký thiết bị.
3. **Nguyên tắc Zero-Trust cho thao tác Chuột & Bàn phím**:
   - Mọi phiên kết nối mặc định chỉ ở trạng thái **Chỉ xem (`View-Only`)**.
   - Server từ chối toàn bộ gói tin `input_event` và `remote_action` cho tới khi phiên được cấp quyền điều khiển tường minh (`control_permission: true`).
4. **Allowlist cho chẩn đoán từ xa**: Chỉ cho phép các lệnh chẩn đoán an toàn (`ipconfig`, `ping`, `tasklist`, `hostname`), ngăn chặn command injection.
5. **Nhật ký kiểm toán (Audit Log)**: Ghi nhận đầy đủ thời điểm, người thực hiện, IP và hành động (`SESSION_CONNECT`, `CONTROL_GRANTED`, `REMOTE_ACTION`, `LAN_DISCOVERY_SCAN`).

## 3. Triển khai nhanh trong mạng LAN & Internet
- **Mạng LAN**:
  1. Chạy `Chay_Remote_Server.bat` trên máy chủ quản trị.
  2. Chạy `Chay_Remote_Agent.bat` trên các máy trạm phòng máy (nhập `ws://<IP-May-Chu>:3090`).
  3. Mở Web quản trị → tab **Điều khiển Từ xa** → bấm **Kết nối LAN / Internet** và nhập địa chỉ `ws://<IP-May-Chu>:3090`.
- **Qua Internet (TLS/WSS)**:
  - Dùng Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:3090`) hoặc Nginx Reverse Proxy có chứng chỉ SSL để mã hóa toàn bộ luồng dữ liệu qua `wss://`.
  - Đổi biến môi trường `REMOTE_ADMIN_TOKEN` và `REMOTE_AGENT_KEY` trước khi đưa ra Internet.
