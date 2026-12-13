# FrameRoom · Dọn dữ liệu production ngày 13/12/2026

Đã đối chiếu sau khi ghi trên Supabase FrameRoom. Lịch sử production khớp cả 49 phiên bản trong thư mục migrations. Đợt này chỉ thay đổi dữ liệu, Storage và cơ sở dữ liệu. Chưa triển khai web, API hoặc worker.

| Hạng mục | Trước | Sau |
| --- | ---: | ---: |
| Tệp chưa ghép được trong bucket portfolio-images | 167 | 0 |
| Cặp ảnh công khai vượt ngưỡng tương tự | 14 | 0 |
| Ảnh công khai | 1.196 | 1.182 |
| Ảnh công khai thiếu vector tương thích | 202 | 0 |
| Tổng vector lưu trong bảng image_embeddings | 994 | 1.196 |
| Album đã công bố chưa bị xóa nhưng không có ảnh hiển thị | | 0 |

## Tệp trong Storage

Đã đối chiếu đường dẫn tệp chính và thumbnail với toàn bộ bản ghi, kể cả ảnh ẩn, album xóa mềm và lượt tải lên đang chờ. Đã dò đường dẫn và tên tệp trong các bảng ứng dụng có thể chứa liên kết. Tất cả 167 tệp đều trên 7 ngày tuổi và không tìm thấy tham chiếu trong phạm vi đã kiểm tra. Không thể kiểm tra liên kết lưu ngoài hệ thống.

- 153 tệp trong thư mục intake mang đuôi JPG, có MIME WebP. Tên mỗi tệp chứa đúng mã SHA-256 nằm trong bảng loại trừ của crawler.
- 14 tệp WebP còn lại là 7 cặp ảnh chính và thumbnail. Đây là nhóm khác với 14 cặp ảnh tương tự trong bảng bên dưới.
- Đã dùng Supabase Storage API chuyển 167 tệp sang bucket riêng tư `portfolio-quarantine-20261213` trong cùng dự án, giữ nguyên tên và đường dẫn tương đối. Từng lần chuyển đã đối chiếu kích thước và ETag. Tổng dung lượng 16.649.300 byte. Không có đường dẫn nào còn ở cả hai bucket.
- [Kiểm kê lại](../notebooks/portfolio_inventory.sql) cho thấy 1.215 tệp chính và 8 thumbnail đúng quy ước. Không thiếu tệp chính. Việc chuyển kho không giải phóng dung lượng và không tự động xóa tệp sau một khoảng thời gian.

## Ảnh mẫu gần trùng

Các số thứ tự và mã rút gọn khớp [báo cáo đối soát ban đầu](doi-soat-anh-2026-12-13.md). Cả 28 bản ghi đều là ảnh mẫu crawler từ Pinterest. Đã đối chiếu SHA-256 và khóa pixel với nguồn có sẵn trong bộ dữ liệu cục bộ. So sánh sau khi xoay theo EXIF và đưa về RGB 256 × 256 cho chênh lệch trung bình từ 0,50 đến 2,02 trên thang 255. Các ảnh không trùng nguyên byte. Kết quả này không xác định tác giả hoặc quyền sử dụng.

Giữ bản có nhiều điểm ảnh hơn. Nếu bằng nhau, ưu tiên bản có chú thích, nhiều nhãn hơn, rồi tới thời gian tạo sớm hơn và ID. Đã đặt `is_hidden=true` cho một bản mỗi cặp. Không gộp nhãn, chuyển quyền, xóa bản ghi hoặc xóa tệp. Hai cặp cuối thuộc cùng hồ sơ, 12 cặp đầu thuộc các hồ sơ khác nhau.

| Cặp | Giữ hiển thị | Đã ẩn | Chênh lệch RGB trung bình |
| ---: | --- | --- | ---: |
| 1 | d1704166 | 3419bb18 | 0,91 |
| 2 | 0ab36e9d | 69824ab6 | 1,54 |
| 3 | 06f83069 | 24189a0b | 2,02 |
| 4 | 3cbc546a | c7da712a | 1,01 |
| 5 | 6022ec48 | 0f1dd5b6 | 1,28 |
| 6 | 8a2af59e | ef63d57a | 0,50 |
| 7 | 7701476a | c16837e1 | 0,82 |
| 8 | 72fbb390 | 20b57207 | 1,52 |
| 9 | fa6cd323 | d2eb1a03 | 0,96 |
| 10 | dfdbd183 | 9628619c | 1,35 |
| 11 | 8c7df84e | fd81f3bc | 1,05 |
| 12 | a67e5264 | d2d53fb9 | 1,00 |
| 13 | c07b27f6 | dac9beca | 0,97 |
| 14 | c3ee458e | a4a5fa1a | 0,94 |

Sau khi ghi, [truy vấn rà soát](../notebooks/portfolio_similarity_review.sql) trả 0 cặp. Phép đo chỉ phát hiện các cặp đạt ngưỡng hiện tại. Ảnh cắt lại hoặc đổi màu mạnh có thể nằm ngoài ngưỡng. Còn 17 ảnh đã ẩn từ trước và 1 ảnh thuộc album xóa mềm chưa có đủ dấu vân tay. Tất cả ảnh đang hiển thị và ảnh nháp còn hoạt động đều có đủ dấu.

## Vector và tìm kiếm

Đã dùng SigLIP2 base patch16 224 ở revision `75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2` trên CPU cục bộ. Đọc 202 ảnh trong RAM, kiểm tra SHA-256 với tệp lưu trữ và chỉ lưu kết quả vector kèm thông tin đối chiếu trong `.artifacts/frame-clean-20261213/vectors.parquet`. Tệp cục bộ này nằm ngoài Git. Không gửi ảnh cho bên thứ ba.

Đã thêm 202 hàng mới trong một giao dịch, giữ nguyên 994 hàng cũ. Cả 1.196 vector có 768 chiều, độ dài chuẩn hóa sai lệch dưới 0,0001 và mã nguồn khớp ảnh. Trong số đó, 14 vector thuộc các ảnh mẫu vừa ẩn vẫn được giữ để có thể khôi phục. 1.182 ảnh công khai còn lại có 982 vector dùng mã nguồn cũ và 200 vector dùng mã của tệp đang lưu. [Danh sách cần bổ sung](../notebooks/portfolio_embedding_manifest.sql) trả về rỗng.

Ở quyền khách, 100 ID đầu cùng thứ tự cho từng cặp “ánh sáng” và “anh sang”, “ảnh chân dung” và “anh chan dung”. Không có ID đã ẩn trong mẫu. Thử gọi hàm xếp hạng với một vector lưu sẵn và từ khóa “chân dung” cũng nhận đủ 13 kết quả yêu cầu. Chưa đo độ chính xác ngữ nghĩa trên tập câu hỏi có đáp án.

## Cấu trúc crawler

[Migration 20261213000400](../supabase/migrations/20261213000400_archive_crawler_metadata.sql) đã được thử trong giao dịch hoàn tác và áp dụng lên production. Dữ liệu nhập cũ được kiểm tra từng hàng trước khi bỏ 8 cột ở 3 bảng public.

| Vị trí mới | Dữ liệu giữ lại |
| --- | --- |
| private.portfolio_image_imports | Metadata của 1.207 ảnh, bao gồm khóa crawler và trạng thái gán nhãn |
| crawler_archive.photographers, crawler_archive.portfolios | Khóa và thứ tự của 36 hồ sơ, khóa của 38 album |
| crawler_archive.dataset_studio_sets, crawler_archive.dataset_studio_set_images | 17 bộ cũ và 1.105 liên kết |
| crawler_archive.duplicate_review | ID, mã băm và mốc cập nhật cho 14 cặp |
| crawler_archive | 4 hàm thao tác Dataset Studio và 1 hàm trigger cũ |

Giữ 306 dấu loại trừ trong bảng dataset_image_rejections và hai loại SHA-256 còn dùng khi tìm ảnh. Hàm tìm kiếm và truy vấn xuất vector đọc dấu pixel qua bảng nhập riêng. Đã ngừng trigger nhập dữ liệu cũ và đưa các hàm Dataset Studio ra khỏi public. Công cụ crawler cũ phụ thuộc các hàm và cột đó sẽ không hoạt động trực tiếp nữa. Đã cập nhật schema tham khảo, kiểu TypeScript sinh từ production và hai câu lệnh tạo dữ liệu demo.

## Khôi phục khi cần

- **Tệp** — Trong Supabase Storage, xác minh đường dẫn gốc còn trống, chuyển đúng đối tượng từ `portfolio-quarantine-20261213` về `portfolio-images` với cùng đường dẫn tương đối. Kiểm tra lại kích thước, ETag và liên kết bản ghi. Không thao tác trực tiếp trên bảng storage.objects.
- **Ảnh mẫu** — Bảng crawler_archive.duplicate_review lưu đầy đủ UUID. Khi hiện lại một ảnh, đối chiếu hidden_id, hidden_digest và hidden_at với id, stored_sha256 và updated_at hiện tại. Chỉ bỏ ẩn khi cả ba khớp và không có yêu cầu ẩn mới. Điều này tránh ghi đè một quyết định kiểm duyệt sau đợt dọn.
- **Dữ liệu crawler** — Khi cần tra cứu, nối metadata đã lưu theo ID. Để bật lại công cụ cũ cần migration riêng khôi phục cột, chỉ mục, hàm, trigger và quyền truy cập. Các hàm lưu trữ vẫn chứa tên bảng public trước đây. Không gọi lại trực tiếp.
