# Đối soát ảnh portfolio ngày 13/12/2026

Đây là số liệu trước khi xử lý. Xem [danh sách đã giữ, đã ẩn và cách khôi phục](don-du-lieu-production-2026-12-13.md) để biết trạng thái sau khi dọn production.

Đã ghi đủ SHA-256 của tệp lưu trữ, dấu cạnh và mẫu màu cho **1.197 ảnh** chưa ẩn, thuộc các bộ ảnh chưa bị xóa, kể cả bản nháp. Số tệp tải lỗi và số ảnh còn thiếu dấu đều bằng 0. Các mã băm từ lần nhập dữ liệu cũ vẫn được giữ riêng.

**Không có tệp trùng khớp hoàn toàn theo SHA-256.** Phép so sánh hình ảnh cho thấy 28 ảnh tạo thành 14 cặp gần giống. Có 12 cặp thuộc các hồ sơ khác nhau và 2 cặp cùng chủ. Một hồ sơ là một nhiếp ảnh gia hoặc một studio. Hai hồ sơ có thể do cùng một người quản lý.

Đây là tín hiệu để đối chiếu bằng mắt. Chưa xác định tác giả gốc hoặc quyền sử dụng. Tất cả ảnh trong bảng đều thuộc các bộ ảnh đã công khai tại thời điểm quét. Không có ảnh nào bị xóa hoặc ẩn trong đợt này.

## Các cặp cần xem lại

Liên kết mở trang chi tiết trên bản web chạy tại `http://localhost:5173`. Nhãn liên kết là 8 ký tự cuối của mã ảnh. Bảng xếp các cặp khác chủ lên trước.

| STT | Hồ sơ | Ảnh A | Ảnh B | Số bit cạnh khác nhau trên 64 | Chênh lệch màu trung bình trên 255 |
| ---: | --- | --- | --- | ---: | ---: |
| 1 | Khác chủ | [d1704166](http://localhost:5173/portfolios/01a1eedb-450e-72cd-b1cf-1e084f4b459b/photos/01a1ef48-8147-7874-94fa-44c5d1704166) | [3419bb18](http://localhost:5173/portfolios/01a1eedb-38fa-7e37-b4af-96a70e763db2/photos/01a1ef70-5383-7c20-a015-63283419bb18) | 0 | 0,19 |
| 2 | Khác chủ | [69824ab6](http://localhost:5173/portfolios/01a1e28e-2481-7f7c-a111-1913e22a7567/photos/01a1e28f-fbd5-71cf-83a6-e91b69824ab6) | [0ab36e9d](http://localhost:5173/portfolios/01a1e28d-b3f0-7c3f-b5c5-49897bc3551a/photos/01a1e290-5509-735f-b555-6a6e0ab36e9d) | 0 | 0,25 |
| 3 | Khác chủ | [06f83069](http://localhost:5173/portfolios/01a1eeda-2fb8-7f26-8b30-3a0eb89f23cf/photos/01a1ef36-875d-7fb2-9965-c82306f83069) | [24189a0b](http://localhost:5173/portfolios/01a1eeda-3c7a-7e54-bf9d-39d43997e49e/photos/01a1ef37-58bd-7653-9c99-b37624189a0b) | 0 | 0,41 |
| 4 | Khác chủ | [c7da712a](http://localhost:5173/portfolios/01a1e28d-b3f0-7c3f-b5c5-49897bc3551a/photos/01a1e290-b0f0-7f5a-b95f-06b8c7da712a) | [3cbc546a](http://localhost:5173/portfolios/01a1e28e-5a91-7a8c-8b9b-f829315bf2b6/photos/01a1e29d-8719-7f61-9a56-47813cbc546a) | 0 | 0,52 |
| 5 | Khác chủ | [0f1dd5b6](http://localhost:5173/portfolios/01a1e2ac-0a5c-706d-be79-2cae402cae0a/photos/01a1e2ae-26e8-7261-8b94-2d040f1dd5b6) | [6022ec48](http://localhost:5173/portfolios/01a1e2ab-fc27-7532-ba27-5371b977a846/photos/01a1ef0c-7457-7d99-8a2d-b7a96022ec48) | 0 | 0,69 |
| 6 | Khác chủ | [8a2af59e](http://localhost:5173/portfolios/01a1e2ac-6882-7963-a8db-ddf18a219d59/photos/01a1e2af-7590-7ddd-b638-ce198a2af59e) | [ef63d57a](http://localhost:5173/portfolios/01a1e2ac-709a-7e2f-9326-268d81f067db/photos/01a1e2af-df15-7493-973a-7524ef63d57a) | 1 | 0,10 |
| 7 | Khác chủ | [c16837e1](http://localhost:5173/portfolios/01a1e2ab-fc27-7532-ba27-5371b977a846/photos/01a1e2ad-fb74-7299-98ea-ecc1c16837e1) | [7701476a](http://localhost:5173/portfolios/01a1e2ac-15f1-78a9-b706-82b2bba1bfa0/photos/01a1e2ae-5e0b-72f2-a518-d5e57701476a) | 1 | 0,31 |
| 8 | Khác chủ | [20b57207](http://localhost:5173/portfolios/01a1e2ac-1e36-7225-8f7f-8624552dc338/photos/01a1e2af-b2e6-70c9-a76f-a3e120b57207) | [72fbb390](http://localhost:5173/portfolios/01a1e2ac-709a-7e2f-9326-268d81f067db/photos/01a1e2b0-d752-727e-a469-eed572fbb390) | 1 | 0,54 |
| 9 | Khác chủ | [fa6cd323](http://localhost:5173/portfolios/01a20cb5-8c57-78b4-b3a3-5154ee78cb48/photos/01a20cb6-4e3a-7979-85ac-a11dfa6cd323) | [d2eb1a03](http://localhost:5173/portfolios/01a20cb5-8328-702a-be82-73d5bf66694f/photos/01a20cb6-560a-78a3-ae81-9139d2eb1a03) | 1 | 1,03 |
| 10 | Khác chủ | [dfdbd183](http://localhost:5173/portfolios/01a1eedb-450e-72cd-b1cf-1e084f4b459b/photos/01a1ef60-6617-79c8-bb50-ed2adfdbd183) | [9628619c](http://localhost:5173/portfolios/01a1eedb-38fa-7e37-b4af-96a70e763db2/photos/01a1ef6e-82e4-70c4-8584-decd9628619c) | 1 | 1,13 |
| 11 | Khác chủ | [8c7df84e](http://localhost:5173/portfolios/01a20cb5-8328-702a-be82-73d5bf66694f/photos/01a20cb6-22a9-7d77-9017-4b058c7df84e) | [fd81f3bc](http://localhost:5173/portfolios/01a20cb5-97f5-7156-96d7-dbe0347d316f/photos/01a20cb6-3fa0-7551-b85e-3ed3fd81f3bc) | 2 | 0,39 |
| 12 | Khác chủ | [a67e5264](http://localhost:5173/portfolios/01a1e2ac-6882-7963-a8db-ddf18a219d59/photos/01a1e2af-6b4c-7a87-b163-a2f0a67e5264) | [d2d53fb9](http://localhost:5173/portfolios/01a1e2ac-1e36-7225-8f7f-8624552dc338/photos/01a1e2af-d548-768f-ace6-f470d2d53fb9) | 2 | 0,63 |
| 13 | Cùng chủ | [c07b27f6](http://localhost:5173/portfolios/01a20cb5-dfb6-7441-9710-4b7f1b5c3fae/photos/01a20cbd-bb2c-7a61-b422-4d73c07b27f6) | [dac9beca](http://localhost:5173/portfolios/01a20cb5-dfb6-7441-9710-4b7f1b5c3fae/photos/01a20cbe-d076-7d02-8647-0df4dac9beca) | 0 | 0,25 |
| 14 | Cùng chủ | [a4a5fa1a](http://localhost:5173/portfolios/01a1e2ac-15f1-78a9-b706-82b2bba1bfa0/photos/01a1e2ae-c3cb-7738-81e7-b30ba4a5fa1a) | [c3ee458e](http://localhost:5173/portfolios/01a1e2ac-15f1-78a9-b706-82b2bba1bfa0/photos/01a1ef11-39a8-7b3c-bbdc-35a3c3ee458e) | 2 | 0,24 |

## Cách đọc kết quả

- Dấu cạnh ghi lại thay đổi độ sáng theo chiều ngang. Mẫu màu gồm 9 × 8 điểm RGB. Hai số càng nhỏ thì hai mẫu càng giống nhau.
- Ngưỡng sàng lọc gồm tối đa 3 bit cạnh khác nhau, chênh lệch tỷ lệ khung hình theo thang logarit dưới 0,015 và sai khác màu trung bình tối đa 3 trên 255. Khi đối chiếu từng cặp, ít nhất một ảnh phải có độ biến thiên đủ lớn để đánh giá.
- Hai ảnh cùng cảnh có thể cho mẫu gần nhau. Ảnh bị cắt khung, lật hoặc chỉnh màu mạnh có thể không nằm trong danh sách này.
