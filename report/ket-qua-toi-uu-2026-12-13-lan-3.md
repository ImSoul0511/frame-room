# FrameRoom · Kết quả tối ưu đợt 3 · 13/12/2026

Đợt này tập trung vào duyệt ảnh, tìm ảnh và thao tác trên điện thoại. Mã mục dẫn về [bản rà soát 104 vấn đề](feedback-luong-web-2026-12-13-lan-2.md). Phần đã làm trước đó nằm ở [đợt 1](ket-qua-toi-uu-2026-12-13.md) và [đợt 2](ket-qua-toi-uu-2026-12-13-lan-2.md).

## Duyệt và nhóm ảnh

| Tình huống | Thay đổi và phạm vi đã kiểm tra |
| --- | --- |
| G06, G07 · Máy ghép nhầm hoặc bỏ sót | Người chụp chọn các ảnh trong vòng xem trước còn mở để sửa. Có thể gộp từ hai ảnh, tách các ảnh đã chọn thành từng ảnh riêng hoặc trả chúng về chế độ tự động. Tối đa 500 ảnh một lần. Nhóm thủ công được giữ khi thêm ảnh. Lưới thu gọn ưu tiên đại diện đã chọn và hiển thị số lượng đã chọn trong nhóm. |
| G07 · Hai người cùng sửa | API so sánh vòng, ảnh và khóa nhóm trước khi ghi. Nếu có thay đổi xung đột hoặc tác vụ tự động đang chạy, API trả 409, giao diện đọc lại dữ liệu. Nếu mạng lỗi 503, phần chọn vẫn còn để thử lại. Không tự ghi đè từng phần. |
| G02 · Khách bấm gửi khi còn đang chọn | Màn chọn chỉ cho tiếp tục sang bước đánh dấu hoặc xem lại. Bước gửi nằm sau đó. Chế độ so sánh vẫn theo quyền của từng bước. |
| G09 · Ảnh từ nhiều thư mục Drive | Khi chỉ chọn từ Drive, khách được xem lại tên thư mục và danh sách tệp. Khi tên có dấu hiệu trùng, khách cần xác nhận trước khi tiếp tục. Chưa kiểm tra nội dung nhị phân trên Drive nên tệp đổi tên vẫn có thể được tính hai lần. |
| H10, H12 · Tải ảnh và đọc lại dữ liệu | URL ảnh nhỏ và ảnh chính được cấp theo lô. Lưới ưu tiên ảnh nhỏ và thử ảnh chính nếu ảnh nhỏ lỗi. Trong bài thử tải hai ảnh xem trước, trình duyệt chỉ đọc lại dữ liệu buổi chụp một lần sau lô. Đây là số lượt đọc dữ liệu, chưa tính yêu cầu gửi từng tệp. |

[Ảnh chụp hộp chỉnh nhóm trên màn 375 px](sau-toi-uu-2026-12-13/nhom-anh-375.png) · [Giao diện](../apps/web/src/features/booking/PhotoGroups.tsx) · [Xử lý nhóm tự động](../apps/api/src/services/gallery-groups.ts) · [Kịch bản thử](../tests/e2e/photo-proofing.spec.ts)

## Tìm ảnh và cuộn trang

- **H02** · Kho ảnh và tab Phong cách dùng chung truy vấn khi điều kiện giống nhau. Kết quả còn mới trong 60 giây. Trong bài thử chuyển từ kho ảnh sang Phong cách, trình duyệt chỉ gọi API ảnh một lần. Các trang loại trùng theo ID khi nối danh sách.
- Chuẩn hóa từ khóa về Unicode NFC, bỏ khoảng trắng thừa. Hai màn đều gửi “ánh sáng” khi nhận từ khóa gõ theo dạng dấu tách rời và có nhiều khoảng trắng. Việc bỏ dấu và tính thứ hạng vẫn còn phụ thuộc SQL và dữ liệu tìm kiếm.
- Với `pagination=explicit`, API đọc tối đa 13 hàng cho mỗi trang 12 ảnh, dùng hàng dư để xác định còn trang kế hay không. Trang sau vẫn bắt đầu cách trang trước 12 hàng. Các ứng dụng không gửi tùy chọn này vẫn nhận mảng như cũ. Cả hai màn báo hết kết quả khi trang cuối đủ 12 ảnh. Bài thử hai trang có một ID lặp cho ra 23 ảnh khác nhau và không gọi trang 3.
- Phần xếp hạng vẫn có thể tính lại khi chuyển trang. Phân trang theo vị trí còn có thể bỏ sót ảnh nếu dữ liệu thay đổi giữa hai lượt. Chưa đo độ chính xác trên bộ từ khóa tiếng Việt do người dùng chấm.

[Truy vấn dùng chung](../apps/web/src/features/catalog/useDiscoveryPhotos.ts) · [Kiểm tra API](../apps/api/src/routes/catalog.test.ts) · [Kiểm tra trên trình duyệt](../tests/e2e/photo-discovery.spec.ts)

## Điện thoại và đăng nhập

- **M04** · Nút “Khám phá những khung hình” hiện trọn trên màn 320 × 640 và 375 × 812, mở thẳng kho ảnh và giữ dự án đang chọn. Mục thể loại vẫn có ở bên dưới. Đã tăng vùng chạm của nút chuyển ảnh, tách vị trí đổi ngôn ngữ khỏi đăng nhập và rút ngắn gợi ý tìm kiếm.
- **A02** · Form đăng ký hiện hai vai trò dưới dạng nút chọn. Chọn nhiếp ảnh gia để mở danh sách thể loại ngay tại chỗ. Đã thử chọn tới giới hạn, bỏ một lựa chọn rồi chọn lại. Bước hoàn thiện hồ sơ giữ vai trò đã đăng ký nếu có.
- Khách mới vào trang công khai chưa cần tải thư viện đăng nhập. Khi có dấu hiệu phiên cũ, mở trang xác thực hoặc nhận đăng nhập từ tab khác, ứng dụng tải thư viện này. Đã thử chuyển trạng thái khi đăng nhập ở tab khác và khôi phục kết nối khi hộp thư đóng. Chưa xác minh nguyên nhân đăng xuất lặp trên điện thoại thật.

[Trang chủ 320 px](sau-toi-uu-2026-12-13/trang-chu-320.png) · [Trang chủ 375 px](sau-toi-uu-2026-12-13/trang-chu-375.png) · [Đăng ký 375 px](sau-toi-uu-2026-12-13/dang-ky-lan-3-375.png)

## Số đo và kiểm tra

| Tệp JavaScript chính | Đợt 2 | Đợt 3 | Giảm |
| --- | ---: | ---: | ---: |
| Sau khi thu gọn | 1.091.770 byte | 867.117 byte | 20,6% |
| Nén gzip cục bộ | 317.976 byte | 260.044 byte | 18,2% |

Chromium mở bản build ở 375 px, xác nhận thư viện Supabase chỉ được tải sau khi bấm tạo tài khoản trong phiên khách mới. Số liệu trên đo một tệp, chưa phản ánh toàn bộ tài nguyên hay thời gian tải trang. Vite vẫn cảnh báo có tệp lớn hơn 500 kB.

- Vitest đạt **418/418** trong 41 tệp. TypeScript của web và API, ESLint trên các tệp TypeScript đã sửa, kiểm tra khoảng trắng bằng Git và build Vite đều đạt.
- Đã chạy từng nhóm Playwright về đăng ký, chuyển tab, phiên hết hạn, mất kết nối, chat, album, duyệt ảnh, trang chủ và tìm ảnh. Lượt cuối về lưới ảnh, phân trang và dùng lại kết quả đạt 7/7. Các ca nghiệp vụ dùng dữ liệu giả lập trên Chromium. Chưa chạy toàn bộ bộ kiểm thử với dịch vụ thật.
- Thử SQL chỉnh nhóm bằng bảng tạm trong giao dịch rồi hoàn tác. Gộp được hai ảnh, không cập nhật hàng sai vòng hoặc sai khóa, giữ được hai ảnh chỉnh thủ công khi chạy bước tự động. Chưa đo tỷ lệ gom sai trên ảnh người chụp đã phân loại.

## Triển khai và dữ liệu còn chờ

Đã đồng bộ migration trên Supabase production ngày 13/12/2026. Đối chiếu trực tiếp cho thấy hai phiên bản 20261213000100 và 20261213000200 đã có trong lịch sử, nhưng hàm tìm ảnh đang chạy thiếu điều kiện giữ từ “ánh” trong “ánh sáng”. Đã áp dụng [migration 20261213000300](../supabase/migrations/20261213000300_require_anh_sang_phrase.sql) để cập nhật riêng hàm này.

Sau khi chạy, cả 48 mã phiên bản đều khớp. Nội dung hai hàm tìm ảnh và tìm nhà cung cấp khớp bản cục bộ. Đã xác nhận bảng chờ tải ảnh, 9 cột và 2 chỉ mục của bản cập nhật portfolio. Truy vấn chỉ đọc với quyền khách trả cùng 100 ID đầu theo cùng thứ tự cho “ánh sáng” và “anh sang”, cũng như “ảnh chân dung” và “anh chan dung”.

Chưa triển khai web, API hay tiến trình nền. Phần chỉnh nhóm dùng cột hiện có, không cần thêm migration. Khi triển khai cần cập nhật cả API và tiến trình gom nhóm để nhận diện các khóa thủ công.

Cập nhật sau đợt 3 — [Kết quả dọn dữ liệu production](don-du-lieu-production-2026-12-13.md) ghi nhận migration thứ 49, 167 tệp đã chuyển kho riêng, 14 bản ảnh mẫu đã ẩn và 202 vector đã bổ sung.
