# FrameRoom · Đợt tối ưu ngày 13/12/2026

Đối chiếu theo [bản rà soát lần 2](feedback-luong-web-2026-12-13-lan-2.md). Bảng dưới bao quát 41 mục mức cao. Một số mục mới xử lý được phần mã hoặc kiểm kê. Các số liệu DB là ảnh chụp tại thời điểm thử. Chưa triển khai web, API, migration hoặc tác vụ ghi lên hệ thống dùng chung.

## Phạm vi theo luồng

| Mã | Thay đổi và giới hạn |
| --- | --- |
| M01, M02, M05, M07 | Header tự xuống dòng theo chiều rộng, ẩn thao tác lặp khi vào trang đăng nhập, giữ Tác phẩm dễ thấy. Thẻ nhà cung cấp dùng một cột ở cỡ trung gian. Tiêu đề thể loại gọn hơn, có chỗ cho ảnh ngay màn đầu. |
| P01, P10 | Trang tạo lưu tệp và thông tin vào IndexedDB theo tài khoản và ngữ cảnh studio lúc mở. Lưu mốc khi đã nhận đường dẫn và khi đã gắn ảnh. Tải lại sau lỗi giữ những tệp còn thiếu. Có cảnh báo khi đang tải hoặc lưu cục bộ thất bại. Không đồng bộ sang máy khác. Đóng trang giữa yêu cầu mạng vẫn có một khoảng ngắn chưa kịp lưu phản hồi. |
| P02, P07, P08, P12 | Có thể công khai sau khi cả lô thành công hoặc đăng từ bộ nháp. Kiểm tra tệp trước khi tạo, báo lỗi theo tên tệp và phân biệt lỗi phải bỏ ảnh với lỗi thử lại được. Album ví dụ trong gói có nguồn gốc ảnh và nhãn. Không tự đăng lại sau khi tải lại tab. |
| T01, T02, T03, T05 | Bộ nhãn áp dụng một lần, khớp đủ các nhãn. Tìm tiếng Việt có dấu, không dấu và qua bí danh. Giữ từ khóa, thành phố và thể loại khi đổi chế độ, bỏ tiêu chí không dùng. Danh bạ xét cả trường phong cách. Các từ có nghĩa phải cùng khớp, vector chỉ xếp hạng trong tập đó. Các thay đổi SQL phụ thuộc migration mới. Tìm tự do theo địa danh vẫn khác lọc thành phố. |
| T11 | Đã đổi danh sách đầu vào sang chế độ bổ sung phần thiếu và kiểm tra mã băm khi nhập. Còn 202/1.196 ảnh công khai thiếu vector tương thích. Chưa chạy mô hình hay nhập vector mới. |
| B01, B02, B04, B06, B12 | Ghi nhớ khung giờ và dự án lúc hỏi, xác nhận trước khi thay tin chưa gửi. Gói khác giờ hoặc thể loại cần xác nhận khi gửi. Khóa đổi dự án khi đang tải ảnh, giữ nội dung từng dự án trong form và chặn gửi khi chưa đối chiếu phụ phí. Dashboard phân biệt lỗi hoặc chưa tải với số 0. |
| G01, G03, G09 | Có đường quay lại ảnh chứa ghim chưa hợp lệ và danh sách ghi chú bị loại. Cảnh báo tên trùng giữa Drive và ảnh xem trước, yêu cầu xác nhận. Không tự đọc nội dung tệp Drive. |
| A01, A02, A03, A04, A06 | Thu gọn form, giữ đường trở về khi đổi chế độ hoặc khôi phục mật khẩu, báo gián đoạn phiên, gộp yêu cầu làm mới cùng token. Chat nhanh mở lại sau đăng nhập. Nội dung chat và nháp đặt lịch, chọn ảnh theo tab, album tạo mới theo thiết bị. Không đảm bảo khôi phục tệp chat chưa tải xong hay nháp của mọi form. Chưa xác minh nguyên nhân đăng xuất lặp trên thiết bị thật. |
| W01, W02, W04 | API xem ảnh portfolio công khai trả WebP có dấu FrameRoom. Tên ưu tiên tài khoản đăng ảnh, có thể dùng tên hồ sơ hoặc studio cho ảnh cũ. Preview giao khách mới có tên khi truy vấn được tài khoản. Tên trên dấu là bên đăng ảnh. Không gắn danh tính người xem. Bản chỉnh sửa của chủ, tệp giao cuối và ảnh mẫu giao diện có phạm vi khác. Không kiểm soát việc chụp màn hình, chuyển định dạng sau khi tải hoặc truy cập trực tiếp storage ngoài API. |
| W05, W06, W08 | So ảnh với tác phẩm công khai của hồ sơ khác khi gắn ảnh và khi đăng bộ nháp. Tách trùng mã băm khỏi gần giống theo cạnh, màu và tỷ lệ. Loại trường hợp cùng người tải nhận diện được qua đường dẫn chuẩn. Cặp cũ chỉ được đánh dấu để xem xét. Không suy ra ai có bản quyền từ độ giống nhau. |
| H01, H05, H08, H12 | Tối giản phép lọc tìm kiếm. Cache ảnh nhỏ đã xử lý giới hạn 24 MiB trong 5 phút và kiểm tra quyền xem trước mỗi lần đọc. Kiểm tra ảnh chính và ảnh nhỏ song song. Khi đang nhóm ảnh, hỏi trạng thái mỗi 4 giây, nạp lại khi hoàn thành, vẫn đối chiếu workspace mỗi 30 giây. Ảnh nhập cũ có thể còn phải đọc bản chính lần đầu. Lô 12 ảnh vẫn có nhiều lượt gửi. |
| D01, D04 | Kiểm kê cả ảnh ẩn, đã xóa mềm, thumbnail và tệp đang chờ. Phân biệt mã băm nguồn cũ với mã băm tệp đang lưu. Tương thích 994 vector cũ. Chưa xóa hoặc đổi tên tệp, bỏ bảng hay cột crawler. |
| C01 | Chỉnh tương phản ghim và nút đang chọn ở giao diện tối. |

## Những thay đổi khác

- Mở lại danh sách qua nút quay lại giữ vị trí cuộn. Mục Khám phá ở thanh chính có cùng đích cho nhiếp ảnh gia và khách.
- Có dấu nhận biết ảnh đã biên tập, chọn ảnh bìa trước khi tải, chép nhãn sang ảnh còn trống và đếm số ảnh thực sự gắn thành công. Tên sắp xếp ảnh thể hiện đúng trường mô tả.
- Bộ lọc lịch và danh sách dùng chung tập lịch. Tab studio và tab giao ảnh đi theo URL. Thông báo đã đọc cập nhật ngay và hoàn tác nếu ghi thất bại.
- Có chế độ thu gọn nhóm còn một ảnh đại diện. Chuyển ảnh so sánh trên điện thoại giữ vị trí phóng to tương đối. Tác vụ gom nhóm dùng ảnh nhỏ và lưu lại chữ ký cho các lô tiếp theo.
- Chat nhanh tải phần giao diện khi mở. Khi chat đang đóng, lượt đọc danh sách đầu tiên trì hoãn 3,5 giây và chu kỳ đọc nền là 60 giây. Huy hiệu tin mới có thể đến chậm nếu không có sự kiện thời gian thực.

## Kết quả đối soát

[Migration tìm kiếm](../supabase/migrations/20261213000200_photo_relevance.sql) đã chạy thử trong giao dịch và hoàn tác. API chuyển truy vấn nhiều nhãn qua hàm này. Kết quả của DB đang dùng vẫn theo hàm cũ cho đến khi triển khai migration.

| Truy vấn | Hàm cũ | Hàm mới | Số ảnh trả về cũ → mới |
| --- | ---: | ---: | ---: |
| áo dài | 756 ms | 606 ms | 12 → 12 |
| chân dung | 792 ms | 645 ms | 12 → 12 |
| ảnh cưới ban đêm | 1.199 ms | 582 ms | 12 → 0 |
| chụp ảnh xyzkhongtontai | 1.182 ms | 592 ms | 12 → 0 |

Mỗi số đo là một lần gọi từ máy kiểm tra, gồm thời gian mạng, không truyền vector và lấy tối đa 12 ảnh. Với giới hạn 100, thứ tự ID khớp giữa “áo dài” và “ao dai”, giữa “chân dung” và “chan dung”. Phân trang đủ hai nhãn Tông ấm và Ánh sáng tự nhiên cho 289 ảnh. Truy vấn danh bạ “!!!” trả 0.

| Đối soát chỉ đọc | Kết quả |
| --- | --- |
| [Kho tệp](../notebooks/portfolio_inventory.sql) | 1.215 tệp chính khớp bản ghi, 8 thumbnail khớp quy ước, 167 tệp chưa ghép được. Trong 167 tệp có 153 đường dẫn đuôi JPG và 14 WebP. Không có tệp chính bị thiếu. |
| [Ảnh gần giống](../notebooks/portfolio_similarity_review.sql) | 14 cặp, gồm 12 cặp khác hồ sơ và 2 cặp cùng hồ sơ. [Liên kết từng ảnh](doi-soat-anh-2026-12-13.md). |
| [Danh sách vector bổ sung](../notebooks/portfolio_embedding_manifest.sql) | 202 hàng. Tệp nhập phải có mã băm tải về khớp mã của đối tượng đang lưu. |
| API xem ảnh công khai | Kiểm tra trực tiếp một ảnh chính và thumbnail. Cả hai có MIME image/webp, tên tải xuống frameroom-photo.webp và chữ ký WEBP trong nội dung. |

## Kiểm tra giao diện và mã

- Đo 10 màn trên Chromium ở 320, 375, 768 và 1.440 px với dữ liệu giả lập. Không ghi nhận tràn ngang toàn trang ở 40 bố cục. Đo lại 6 màn khách 320 px sau khi chia lưới điều hướng. Trên màn 375 × 812, ảnh đầu trang thể loại bắt đầu tại y = 503 px và form đăng ký tại y = 282 px. Ở máy thật, bàn phím ảo và thay đổi cỡ chữ hệ thống có thể làm bố cục khác đi.
- [Khám phá 320 px](sau-toi-uu-2026-12-13/kham-pha-320.png) · [Khám phá 768 px](sau-toi-uu-2026-12-13/kham-pha-768.png) · [Thể loại](sau-toi-uu-2026-12-13/the-loai-375.png) · [Đăng ký](sau-toi-uu-2026-12-13/dang-ky-375.png)
- [Tác phẩm](sau-toi-uu-2026-12-13/portfolio-375.png) · [Tạo album](sau-toi-uu-2026-12-13/tao-album-375.png) · [Dự án](sau-toi-uu-2026-12-13/du-an-375.png) · [Lịch chụp](sau-toi-uu-2026-12-13/lich-375.png)
- Vitest đạt 403/403. Qua nhiều lượt chạy Playwright, 89 ca khác nhau đã đạt ít nhất một lần, gồm kiểm tra lại các ca lỗi và ba ca khách trong bộ MVP. Một số fixture và kỳ vọng được cập nhật cho API ảnh riêng, thumbnail, bộ lọc xác nhận và điều hướng mới. Không chạy quy trình đặt chụp thật làm thay đổi dữ liệu dùng chung.
- TypeScript của web và API, lint trên các tệp mã nguồn đã chỉnh và build web đều đạt. Vite còn cảnh báo gói JavaScript lớn hơn 500 kB. Chưa chạy import Python hoặc notebook trên GPU.

## Phần còn lại

Các mục mức vừa chưa khép hết. Còn việc chia sẻ nội dung mẫu giữa mọi màn tạo bộ ảnh, so sánh chi tiết vùng nhỏ khi gom nhóm, soạn tin mới trong khi gửi tin trước, liên kết sâu từng thông báo, giảm dữ liệu khi mở một ảnh, gom các quy tắc CSS trùng và tách các thành phần lớn. Việc rà soát 167 tệp và 14 cặp tương tự còn cần bằng chứng về nơi sử dụng và nguồn ảnh. Một cặp giống nhau không phải căn cứ để tự xóa.
