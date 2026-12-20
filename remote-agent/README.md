# Triển khai Thực tế TNUS Remote Control cho 4 Phòng máy (104 Máy)

## Bước 1: Cấu hình Máy chủ Quản trị (1 máy duy nhất)
1. Tạo tệp `.env.remote` ở thư mục gốc dự án (tệp này đã có trong `.gitignore`, không đẩy lên GitHub):
   ```env
   REMOTE_PORT=3090
   REMOTE_DISCOVERY_PORT=3091
   REMOTE_ADMIN_TOKEN=MAT_KHAU_ADMIN_CUA_BAN_2026
   REMOTE_AGENT_KEY=MA_KET_NOI_104_MAY_2026
   ```
2. Mở cổng tường lửa Windows trên máy chủ (PowerShell quyền Administrator):
   ```powershell
   New-NetFirewallRule -DisplayName "TNUS Remote Control TCP 3090" -Direction Inbound -Protocol TCP -LocalPort 3090 -Action Allow
   New-NetFirewallRule -DisplayName "TNUS Remote Discovery UDP 3091" -Direction Inbound -Protocol UDP -LocalPort 3091 -Action Allow
   ```
3. Nháy đúp `Chay_Remote_Server.bat` để khởi chạy máy chủ Relay. Ghi lại địa chỉ LAN hiển thị (VD: `ws://192.168.10.1:3090`).

## Bước 2: Triển khai đồng loạt lên 104 máy (PM1: 30, PM2: 26, PM3: 24, PM4: 24)
1. Mở tệp `remote-agent/agent-config.json` (hoặc bấm nút **Tải agent-config.json** ngay trên giao diện Web) và điền địa chỉ máy chủ LAN:
   ```json
   {
     "serverUrl": "ws://192.168.10.1:3090",
     "agentKey": "MA_KET_NOI_104_MAY_2026",
     "agentId": "AUTO",
     "labId": "AUTO",
     "group": "Phòng thực hành"
   }
   ```
   > **Tự động nhận diện 104 máy**: Khi đặt `AUTO`, Agent tự đọc tên máy Windows (VD: `PM1-01` → `PM1-001`, `PM3-12` → `PM3-012`) hoặc dải IP phòng (`192.168.11.x` → `PM1` ... `192.168.14.x` → `PM4`), nên bạn chỉ cần dùng **1 thư mục duy nhất** cho toàn bộ 104 máy.
2. Chia sẻ thư mục `remote-agent` qua mạng LAN (hoặc copy ra USB / ghost ảnh đĩa) và chạy **`Cai_Dat_Agent_104_May.bat`** trên từng máy.
   - Script sẽ cài Agent vào `C:\ProgramData\TNUS-Remote-Agent`, tự động đăng ký khởi chạy ngầm mỗi khi mở máy Windows (không hiện cửa sổ đen CMD).
   - Muốn gỡ cài đặt: chạy `Go_Cai_Dat_Agent.bat`.

## Bước 3: Bật Wake-on-LAN & Điều khiển qua Internet (tùy chọn)
- **Wake-on-LAN (Bật 104 máy từ xa)**: Bật `Wake on LAN / PCI-E Power On` trong BIOS của các máy FPT Elead / Dell OptiPlex / Asus và cập nhật đúng địa chỉ MAC trong hệ thống.
- **Điều khiển từ nhà qua Internet (WSS mã hóa TLS)**:
  ```powershell
  cloudflared tunnel --url http://localhost:3090
  ```
  Sau đó dán đường dẫn `wss://<ten-mien>.trycloudflare.com` vào nút **Kết nối LAN / Internet** trên giao diện Web.
