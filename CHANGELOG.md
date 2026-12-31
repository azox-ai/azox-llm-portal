# Changelog

## Chưa phát hành

### Tính năng

- Trang `Traffic` (chỉ admin): sơ đồ Zerouter, các tool phía sau và từng tài khoản/provider, kèm số request thành công, thất bại và token; xem theo 1/10/30 phút, 1/3/8/24h và 3/7/30d; tải theo provider và theo tài khoản.
- Portal đọc số liệu mỗi phút từ LiteLLM, 9Router, OmniRoute, GPUStack và vLLM vào SQLite. Nguồn nào không cấu hình thì bỏ qua; nguồn đọc lỗi hiện giờ đọc gần nhất, không hiện số 0.
- Tài khoản Claude/Codex hiện đúng tên như trang `Providers` (thường là email), kèm provider; chỉ admin xem được.
- Hai bảng `Load by provider` và `Load by account` xếp trên dưới, có Token In, Token Out, Cache Read, Cache Write, Uncached In, Reasoning, Total và Cache Rate. Reasoning chỉ gồm phần router ghi nhận được nên có thể thấp hơn thực tế.
- Node lớn trên `Traffic map` chỉ hiện Total Token và Cache Rate bên cạnh số request thành công và lỗi. Token của 9Router/OmniRoute là số router tự đếm; Zerouter là tổng các tool phía sau.
- `Load by account` có logo Claude/Codex/Grok ở đầu dòng và nút bật/tắt từng tài khoản như trang `Providers`. Tài khoản chỉ có trong router (ví dụ Grok) không có nút.
- Sidebar trái thu gọn/mở rộng được, mặc định thu gọn; trình duyệt nhớ lựa chọn. Trên màn hình nhỏ, sidebar mở đè lên nội dung và tự đóng khi chọn trang.
- Số request lỗi của từng tài khoản 9Router hiện thành số, kèm mốc bắt đầu đếm; trạng thái chỉ tính từ mốc đó.
- Nhánh LocalAI hiện đủ workstation: model không có số đếm vLLM được gán máy theo `TRAFFIC_LOCALAI_MODELS`; model chưa khai báo hiện dưới `unknown host` thay vì bị ẩn. Chọn một workstation để xem model chạy trên đó. Workstation gọi thẳng và gọi qua LocalAI được cộng chung một dòng trong `Load by provider`.
- Tài khoản mới hoặc provider nối thẳng vào Zerouter tự xuất hiện, không cần sửa code.

### Kiểm chứng và triển khai

- Cấu hình mới trong `.env.example`: `TRAFFIC_LITELLM_URL`, `TRAFFIC_GPUSTACK_LOG_DIR`, `TRAFFIC_VLLM_URLS`, `TRAFFIC_NAMES`, `TRAFFIC_LOCALAI_MODELS`. Bảng SQLite mới được tạo khi khởi động.
- Cần role chỉ đọc trên một số cột của log LiteLLM, mount chỉ đọc thư mục access log GPUStack, và bản 9Router/OmniRoute có endpoint `/api/internal/portal/traffic`.
- Bảng `traffic_buckets` thêm cột `cache_write` và `reasoning`; lần chạy đầu Portal đọc lại toàn bộ lịch sử 9Router và OmniRoute. Nâng hai router lên bản có `cacheWrite` và `reasoning` trước Portal, nếu không lịch sử hai cột này sẽ trống.
- Lần chạy đầu Portal đọc lại 31 ngày log LiteLLM một lần để biết model nào của LocalAI đã được gọi; không đổi cấu trúc bảng.
- Quay về bản Portal trước cần bỏ hai cột này trước: `ALTER TABLE traffic_buckets DROP COLUMN cache_write; ALTER TABLE traffic_buckets DROP COLUMN reasoning`.
- Log LiteLLM thiếu các request chat chậm đi qua bản OmniRoute chưa sửa ID keepalive; kỳ có chứa thời gian đó sẽ hiện ít thành công hơn thực tế.

## v1.3.12 — 2026-11-04

### Đóng gói và runtime

- Đóng gói trực tiếp từ source `v1.3.11`, bao gồm các sửa lỗi quota/refresh đã tích hợp và model catalog/family/tier; không phụ thuộc image wrapper chỉ có trên một máy.
- Dùng Node `22.23.4-alpine` cho cả stage cài dependencies và stage runtime.
- Cập nhật lockfile trong dải semver hiện có: audit production dependencies không còn cảnh báo. Không thay đổi logic ứng dụng hoặc schema.

### Kiểm chứng và triển khai

- `npm run check`: ESLint pass, 90/90 tests pass. `docker build --pull` thành công; runtime báo Node v22.23.4.
- Chưa kiểm thử migration trên bản sao SQLite thực tế hoặc E2E với provider thật. Backup dữ liệu, thử migration và kiểm tra readiness trước khi triển khai; release này không tự thay đổi container đang chạy.
- Giữ `package.json` version `1.0.0` theo quy ước hiện có; Git tag là phiên bản release.

## v1.3.11 — 2026-10-14

Release source gồm quota-fix đã chạy trên dev (snapshot `62aba01093edc14a33fc5dc914d894bf251652fc`) tích hợp với tám commit mới trên `main` từ `v1.3.10` (`d0cfb3cc`). Tag release đặt trên merge commit PR, **không** trùng artifact Portal dev cũ; Portal dev chưa rebuild/redeploy trong đợt này.

### Tính năng

- Thêm trang catalog model tham chiếu, nhóm family/tier, quản lý trạng thái model và thao tác xóa; tier hiển thị ba badge mỗi hàng. Thao tác quản lý hiển thị toast xác nhận/kết quả (PR #16–#19).
- Quota automation lưu và áp dụng trạng thái tài khoản cùng lịch refresh rõ ràng hơn; UI hiển thị trạng thái quota/refresh đồng bộ với backend.

### Sửa lỗi

- Tránh refresh quota quá sớm hoặc lặp khi đồng bộ tài khoản; bảo toàn thông tin mốc reset/quota qua vòng refresh và sync.
- Cập nhật migration/schema cho dữ liệu quota và các nhánh xử lý không đầy đủ; các route account/admin dùng cùng trạng thái sau refresh.
- Giữ nguyên các phần model catalog/family/tier từ `main` khi tích hợp quota-fix; cherry-pick không có conflict văn bản nhưng đã chạy đầy đủ regression để kiểm behavior.

### Kiểm chứng và triển khai

- `npm run check`: ESLint PASS, Node test suite 90/90 PASS trên nhánh integration.
- Không đổi package.json version `1.0.0` (giá trị cố định từ khởi tạo repo, không phải release semver), không đổi env/credentials hay dữ liệu đang chạy.
- Chưa kiểm thử E2E với provider thật/DB dev, chưa deploy Portal mới; cần backup SQLite, kiểm migration trên bản copy trước khi nâng runtime Portal sau này.
