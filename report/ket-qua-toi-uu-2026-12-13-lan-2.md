# FrameRoom · Đợt tối ưu thứ hai ngày 13/12/2026

Tiếp theo [đợt đầu](ket-qua-toi-uu-2026-12-13.md), đối chiếu với [bản rà soát](feedback-luong-web-2026-12-13-lan-2.md). Đợt này tập trung vào thao tác trên điện thoại, giữ nội dung đang làm và giảm dữ liệu tải khi mở ảnh hoặc chờ tin nhắn.

## Các luồng đã thay đổi

| Mục | Hành vi hiện tại | Kiểm tra và phạm vi |
| --- | --- | --- |
| P03, P05 | Chọn ảnh ngay đầu trang tạo bộ ảnh, bấm cả khung hoặc kéo thả tệp. Chép riêng mô tả hoặc nhãn sang các ảnh còn trống, kèm số lượng ảnh sẽ nhận. Bộ ảnh mẫu của dịch vụ dùng chung thao tác này. | Thử chọn một tệp, thả thêm tệp, chép mô tả, sửa riêng ảnh thứ hai, tải lại rồi thử lại ảnh lỗi. Ảnh đã gắn và trường đã có nội dung được giữ nguyên. Chưa có thao tác hoàn tác cả lô. |
| B03 | Sửa lỗi nút Liên hệ chuyển sự kiện bấm vào hàm xử lý giờ chụp, làm hiện lỗi thời gian. Giữ dự án khi qua chat dù chưa chọn giờ. Giờ hẹn đã qua không được tự điền lại. | Thử riêng luồng chọn giờ UTC+7 và luồng chỉ có dự án. Khi không tải được dự án có thể chọn tạo dự án mới. |
| B13 | Tách tin đang gửi khỏi bản nháp tiếp theo. Khi lỗi, người dùng có thể gửi lại với cùng mã yêu cầu hoặc bỏ riêng tin đó. | Trên 375 × 812 px, giả lập mạng chậm và lỗi 503, gõ tin thứ hai, tải lại trang và gửi lại tin đầu. Kiểm tra nội dung, thứ tự và mã yêu cầu. Mỗi hội thoại gửi lần lượt từng tin. Tab chỉ lưu nội dung và đường dẫn tệp đã tải lên. |
| B14 | Chuông và trang thông báo dùng chung đích đến. Tin về chọn ảnh, bàn giao, lịch và lời mời đi đến đúng phần liên quan. Khi mở liên kết, dấu đọc và bộ đếm cập nhật ngay. | Kiểm tra chỉ ghi đúng một ID. Tin không có đích cụ thể vẫn mở danh sách. Giữ chức năng đọc tất cả. |
| T04, T09 | Nhãn ảnh và thể loại trên thẻ tác giả mở bộ lọc theo tác giả. Có thể bỏ riêng tác giả và giữ nhãn. Phong cách mở tìm kiếm nhà cung cấp. Ô tìm người bỏ ký tự @ đầu tên. Tìm người để mời vào studio xử lý dấu tiếng Việt trên tên hiển thị. | Kiểm tra đích lọc ở 375 và 1.280 px. Truy vấn mới giữ cả hai từ trong “ánh sáng” khi bỏ dấu. Phần xếp hạng ảnh còn phụ thuộc migration. |
| G04, G05, G08 | Trên điện thoại, A và B có hai nút riêng, chỉ rõ bên đang xem. Giảm chiều cao khung khi màn hình thấp. Cho so sánh khi xem lại hoặc chú thích, giữ quyền chọn theo đúng bước. | Ở 320 × 640 px, nút chọn và bỏ chọn hiển thị trọn vẹn. Mở so sánh khi chú thích không có thao tác đổi lựa chọn. |
| G07, G08 | Gom nhóm theo thứ tự ID ổn định. Chọn nhóm gần nhất trong các nhóm có mọi ảnh đạt điều kiện. Kiểm tra thêm độ sáng theo từng vùng 4 × 4 trên mẫu 36 × 32. | Thử đảo thứ tự, chuỗi A–B–C, ảnh hợp nhiều nhóm và thay đổi cục bộ. Giữ nguyên dấu vân tay dùng để dò ảnh trùng portfolio. Quy tắc mới áp dụng khi tác vụ phân nhóm chạy, chưa quét lại nhóm cũ. |
| H03 | Khi chat đóng, một yêu cầu lấy ID hội thoại và ID tin mới nhất thay cho ba danh sách đầy đủ. Trình duyệt so với trạng thái đọc trên máy. | Chromium xác nhận có dấu tin mới trong khi chưa tải danh sách. Mở chat mới tải danh sách. PostgreSQL lập được kế hoạch truy vấn. Chưa đo thời gian chạy trên tài khoản có nhiều tin. |
| H06, H07 | Trang chi tiết lấy ảnh đang xem và tối đa sáu ảnh cùng bộ. Lỗi ảnh chính có nút thử lại. Trình sửa ký URL ảnh và thumbnail theo lô tối đa 200 đường dẫn, làm mới sau bốn phút khi đang mở. | Thử SQL trên bộ có 55 ảnh, nhận 7 hàng, đúng ảnh đầu tiên. Mở cả bộ vẫn nhận đủ 55 hàng. Thử 101 ảnh WebP bằng kho giả lập tạo hai yêu cầu ký 200 và 2 đường dẫn. |
| M06 | Nút chat chuyển xuống sau nội dung khi tạo, sửa, xem album và duyệt ảnh trên màn hình nhỏ. | [Tạo bộ ảnh 375 px](sau-toi-uu-2026-12-13/them-anh-lan-2-375.png) · [Chi tiết ảnh 375 px](sau-toi-uu-2026-12-13/chi-tiet-anh-lan-2-375.png). Ảnh trình duyệt dùng dữ liệu giả lập. Hai thumbnail trắng trong form là tệp PNG một điểm ảnh của bài thử. |

## Kiểm tra

- Vitest đạt 408/408 trong 40 tệp. TypeScript của web và API, ESLint trên các tệp TS/TSX chỉnh trong đợt này, kiểm tra khoảng trắng bằng Git và build Vite đều đạt. Tệp JS chính sau khi thu gọn là 1.091.770 byte. Vite còn cảnh báo kích thước.
- Qua các lượt chạy, 49 ca Playwright khác nhau đạt ít nhất một lần. Bao gồm các ca chạy lại sau khi sửa dữ liệu mô phỏng trang album và lỗi Liên hệ. Lượt cuối đạt 12/12 ca chọn lọc. Chưa chạy lại toàn bộ hệ thống sau từng thay đổi, chưa thử bàn phím ảo trên thiết bị thật.
- Thử [migration xếp hạng ảnh](../supabase/migrations/20261213000200_photo_relevance.sql) trong giao dịch rồi ROLLBACK. Thứ tự 100 ID đầu giống nhau trong từng nhóm “ánh sáng” và “anh sang”, “ảnh chân dung”, “anh chan dung” và “chân dung”. Thử tìm “Đức” và “duc” cho cùng dạng chuẩn hóa. Đây là kiểm tra nhất quán trên một số truy vấn, chưa đo độ chính xác tìm kiếm trên bộ câu hỏi có đáp án.

## Chưa khép lại

- Chưa triển khai web, API hay áp dụng migration lên hệ thống dùng chung. Web và API mới cần đi cùng nhau để dùng đường dẫn kiểm tra tin mới và truy vấn ảnh rút gọn.
- Chưa đo chất lượng gom nhóm trên ảnh do thợ gán nhãn, chưa có công cụ tách và gộp nhóm thủ công. Tín hiệu vùng nhỏ vẫn có thể bỏ sót biểu cảm.
- Chưa xóa 167 tệp cần đối soát hoặc xử lý 14 cặp ảnh tương tự, chưa bổ sung 202 vector còn thiếu theo [số liệu đợt đầu](ket-qua-toi-uu-2026-12-13.md). Chưa dọn dữ liệu crawler trực tiếp trên hệ thống dùng chung.
- Còn công việc giảm gói tải lần đầu, hợp nhất CSS và tách các thành phần dài. Báo cáo này ghi phạm vi đã kiểm tra trong đợt hai, không kết luận toàn bộ 104 mục đã hoàn tất.
