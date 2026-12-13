# FrameRoom · Rà soát lần hai theo hành trình người dùng

**13/12/2026 · Mã đang mở trong workspace, gồm thay đổi chưa commit trên nền `8638b26`**

**104 mục trong 10 nhóm** · 41 mức cao, 63 mức vừa · 20 ảnh minh họa. Số mục bao gồm cả rủi ro theo mã và khoảng cách với tính năng mong muốn. Nhiều mục có chung nguyên nhân.

Một khách mở web vì thích một tấm ảnh phải đi qua khá nhiều nội dung trước khi thấy ảnh, rồi lại phải dò đường để đặt đúng buổi chụp. Ở phía tác giả, khâu dễ mất công nhất là khoảng thời gian **đã chọn ảnh nhưng chưa lưu xong**. Ở phía khách duyệt ảnh, điểm dễ mắc kẹt nhất là **một lỗi ở ảnh khác làm khóa nút gửi ngay tại ảnh đang xem**.

### Những chỗ ảnh hưởng trực tiếp đến buổi demo

| Người dùng đang làm gì | Vấn đề có thể thấy ngay | Bằng chứng |
|---|---|---|
| Tìm người chụp trên tablet | Ở 768 px, chữ “Tiếng Việt” đè lên logo, liên kết xem hồ sơ vượt mép thẻ 44 px. | [Ảnh màn hình](#tablet) |
| Quay lại sau khi phiên kết thúc | Ở 375 × 812, thông báo bắt đầu tại y = 1.046. Màn đầu chỉ cho thấy lời giới thiệu và các đường dẫn đi nơi khác. | [Phiên](#phien) |
| Chuẩn bị một bộ ảnh | Tải lại trước lần lưu đầu làm mất tên bộ, 12 ảnh đã chọn và chú thích vừa nhập. | [Tạo bộ](#tao) |
| Tải hai ảnh, một ảnh bị từ chối vì trùng | Web bảo chọn ảnh khác nhưng nút chính lại mời tải lại chính ảnh lỗi. Số ảnh còn chờ và số đã lưu đều là 1. | [Lỗi một phần](#loi) |
| Tìm ảnh “Tông ấm” và “Ánh sáng tự nhiên” | Thêm nhãn thứ hai làm tập khớp tăng từ 570 lên 819. Chỉ 289 ảnh có đủ cả hai nhãn. | [Tìm ảnh](#tim) |
| Hỏi giờ rồi đặt qua tin nhắn | Giờ đi vào form có thể khác giờ đang viết trong tin nhắn. Đổi dự án trong lúc tải ảnh còn có thể gắn nhầm ảnh tham khảo. | [Đặt chụp](#dat) |
| Chọn đủ 20 ảnh và muốn gửi | Bỏ trống ghim của ảnh 1 rồi sang ảnh 2 làm nút gửi bị khóa. Không có cảnh báo cho biết ảnh nào gây lỗi. Tải lại vẫn ở ảnh 2. | [Duyệt ảnh](#duyet) |
| Cùng một thợ đăng tác phẩm cá nhân và cho studio | Máy so theo hồ sơ sở hữu. Cùng một người có thể bị báo trùng với chính mình, kể cả khi ảnh đối chiếu mới nằm trong bản nháp. | [Dấu ảnh](#dau) |

**Cách đọc** · **Cao** là nguy cơ mất công, hiểu sai kết quả, gửi nhầm hoặc mắc kẹt ở tác vụ chính. **Vừa** là ma sát lặp lại, khó quan sát, thiếu nhất quán hoặc tốn tài nguyên. **UI** là quan sát trực tiếp trong Chromium với dữ liệu mẫu. **DB** là số liệu truy vấn chỉ đọc trên DB cấu hình của dự án. **Mã** là kết quả lần theo điều kiện trong mã nguồn, bao gồm rủi ro có điều kiện. Mã vấn đề dùng để tra cứu, không phải thứ tự triển khai.

### Tra theo nhóm

| Hành trình | Số mục | Các mục mức cao |
|---|---:|---|
| [01 · Điều hướng và mobile](#tablet) | 10 | M01, M02, M05, M07 |
| [02 · Tạo và đăng portfolio](#tao) | 13 | P01, P02, P07, P08, P10, P12 |
| [03 · Tìm kiếm tiếng Việt](#tim) | 13 | T01, T02, T03, T05, T11 |
| [04 · Đặt chụp, chat và studio](#dat) | 14 | B01, B02, B04, B06, B12 |
| [05 · Duyệt và nhóm ảnh](#duyet) | 10 | G01, G03, G09 |
| [06 · Phiên và bản nháp](#phien) | 7 | A01, A02, A03, A04, A06 |
| [07 · WebP, dấu tên và ảnh trùng](#dau) | 8 | W01, W02, W04, W05, W06, W08 |
| [08 · Phản hồi và truy vấn](#toc-do) | 13 | H01, H05, H08, H12 |
| [09 · Dữ liệu cũ và tệp ảnh](#db) | 8 | D01, D04 |
| [10 · Màu và cấu trúc code](#mau) | 8 | C01 |

[Phạm vi đo và bảng vị trí nội dung theo bốn kích thước màn hình](#do)

<a id="tablet"></a>

## 01 · Vào web, xem ảnh và tìm đường trên điện thoại

### M01 · Cao · UI · Các mục đầu trang đè lên nhau ở chiều rộng trung gian

Vào `/explore` bằng tài khoản khách, tiếng Việt. Ở 768 px, logo trải từ x = 49 đến 258. Nút ngôn ngữ nằm từ 73 đến 153, còn ô tìm bắt đầu ở 214. Chữ của hai vùng cùng nằm trên một hàng. Biểu tượng đổi giao diện bị ép vào mép trái. Ở 820 và 900 px, vùng nút ngôn ngữ vẫn giao vùng logo. Người dùng khó đọc tên web và khó biết sẽ bấm trúng đổi ngôn ngữ hay về trang chủ. Ở 1.280 px các vùng này đã tách nhau.

[Ảnh 768 px](kiem-tra-luong-2026-12-13/kham-pha-768.png) · [Đối chiếu 1.440 px](kiem-tra-luong-2026-12-13/kham-pha-1440.png) · [Cấu trúc header](../apps/web/src/components/AppLayout.tsx#L38) · [Điều kiện dưới 761 px](../apps/web/src/profiles.css#L1025)

### M02 · Cao · UI · Thẻ bị cắt riêng bên trong dù trang vừa khít màn

Ngay bên dưới lỗi logo, thẻ đầu ở 768 px rộng 197 px. Phần tên “Linh Studio” chỉ còn 77 px, xuống hai dòng cao tổng cộng 81 px. Giá 1.500.000 ₫, điểm 4,8 và “Xem hồ sơ” bị ép cùng hàng. Mép phải liên kết vượt mép thẻ 44 px ở 768 và 20 px ở 820. Ở 900 px đã nằm trong thẻ. Tên và ảnh vẫn là đường vào hồ sơ, nhưng lời mời thao tác rõ nhất lại bị cắt. Đo độ tràn của cả trang bỏ sót lỗi này.

![Khám phá 768 px, chữ đè trên logo và liên kết cuối thẻ bị cắt](kiem-tra-luong-2026-12-13/kham-pha-768.png)

[Footer không xuống dòng](../apps/web/src/curation.css#L1214) · [Nội dung thẻ](../apps/web/src/features/catalog/ProviderCard.tsx#L110)

### M03 · Vừa · UI · Người tìm nhà cung cấp chưa đọc trọn tên kết quả đầu trong màn đầu

Ở 375 px, bộ lọc đã thu gọn. Thẻ đầu tại y = 522, tên bắt đầu ở 801, chỉ còn 11 px trước mép dưới. Ở 320 × 640, thẻ tại 568, tên ở 806. Trong mẫu thiếu ảnh bìa, vùng lớn nhất của thẻ là câu “Những khung hình mới đang được chuẩn bị”. Sáu thẻ mẫu xếp thành trang cao 4.096 px ở 375. Đây là chi phí riêng của bố cục và trạng thái thiếu ảnh, không phải số đo cho mọi hồ sơ. [Ảnh 375 px](kiem-tra-luong-2026-12-13/kham-pha-375.png) · [Thẻ thiếu ảnh](../apps/web/src/features/catalog/ProviderCard.tsx#L64)

**M04 · Vừa · UI + Mã · Nút chính trang chủ vừa khó thấy vừa mở thêm một tầng lựa chọn.** Ở 375 px, nút “Khám phá những khung hình” nằm từ y = 780 đến 825 trên màn cao 812. Ở 320 px phải cuộn tới y = 971. Nút đi đến vòng thể loại ngay trên trang. Từng ảnh minh họa của cùng thể loại dẫn đến cùng đích. Người bị thu hút bởi một bức cụ thể chưa có đường theo chính bức đó đến người chụp. Các chấm chọn đo được 15 × 36 px trên cả hai màn. [375 px](kiem-tra-luong-2026-12-13/trang-chu-375.png) · [320 px](kiem-tra-luong-2026-12-13/trang-chu-320.png) · [Nút chính](../apps/web/src/pages/ExplorePage.tsx#L22) · [Đích ảnh mẫu](../apps/web/src/features/catalog/GenreMoodboard.tsx#L19)

**M05 · Cao · UI · Khách vào trang ảnh nhưng màn đầu chưa có ảnh.** Từ thể loại Chân dung ở 375 px, ô tìm bắt đầu tại y = 805 và ảnh đầu tại 1.069. Mở một album bốn ảnh, ảnh đầu ở y = 859. Với 320 px, riêng tiêu đề “Một chiều tháng Mười” cao 232 px và ảnh đầu ở y = 1.020. Trên desktop 1.440 × 900, trang thể loại vẫn chỉ cho thấy 87 px đầu của hàng ảnh. Việc mở liên tiếp nhiều thể loại buộc khách cuộn qua cùng phần giới thiệu nhiều lần. [Thể loại](kiem-tra-luong-2026-12-13/the-loai-375.png) · [Album ở 320 px](kiem-tra-luong-2026-12-13/album-320.png)

**M06 · Vừa · UI · Nút nổi nằm trên tác phẩm.** Tại 375 px, ảnh chính trải từ y = 473 đến 952. Nút chat 49 × 49 px ở y = 745 chiếm một phần góc phải ảnh khi vừa mở. Tên tác giả và đường vào hồ sơ lại ở khối bắt đầu từ y = 951. Với ảnh dọc, khách phải cuộn để biết ai chụp trước khi quyết định liên hệ. [Chi tiết ảnh](kiem-tra-luong-2026-12-13/anh-375.png) · [Vị trí nút](../apps/web/src/curation.css#L200)

**M07 · Cao · UI · Người chụp khó tìm chính mục quản lý tác phẩm.** Ở 375 px, hàng điều hướng chính cần 466 px cho vùng nhìn thấy 319 px. Trên trang Tác phẩm, hàng đầu chỉ hiện tới Lịch chụp. Hàng tài khoản bên dưới lặp Lịch chụp và Dự án, cũng cắt trước mục Tác phẩm. Màn hình ghi “Góc nhìn của bạn”, nên cả dấu mục đang chọn lẫn tên trang quen thuộc đều khó thấy. [Tác phẩm](kiem-tra-luong-2026-12-13/portfolio-375.png) · [Menu theo vai trò](../apps/web/src/components/PrimaryNavigation.tsx#L40)

**M08 · Vừa · UI + Mã · Cùng một nhiệm vụ nhưng thanh đầu thay đổi mạnh giữa hai bước.** Đi từ Tác phẩm sang Tạo bộ ảnh ở 375 px, header giảm từ 252 xuống 104 px, ô tìm và hàng tài khoản biến mất. Từ Khám phá sang trang ảnh, header của khách lại tăng từ 151 lên 307 px. Một phần nội dung bị đẩy xuống đúng lúc người dùng đang chờ xem kết quả. [Tác phẩm](kiem-tra-luong-2026-12-13/portfolio-375.png) · [Tạo bộ](kiem-tra-luong-2026-12-13/tao-album-375.png) · [Quy tắc riêng theo màn](../apps/web/src/profiles.css#L1025)

**M09 · Vừa · Mã · Cùng nhãn Khám phá dẫn tới hai nơi.** Người chụp vào `/inspiration`, khách vào `/explore`. Người chụp có nhu cầu thuê đồng nghiệp hoặc đang đối chiếu hướng dẫn với khách sẽ thấy một bộ lọc và loại kết quả khác. [Điều hướng](../apps/web/src/components/PrimaryNavigation.tsx#L40)

**M10 · Vừa · Mã · Quay lại không luôn đưa về nơi vừa xem trong danh sách.** Khi đổi đường dẫn mà thiếu hash, layout gọi cuộn về đầu. URL có thể còn đủ tiêu chí nhưng không ghi thẻ vừa mở. Nếu vào thẳng link ảnh ở tab mới, “Quay lại” dự phòng đi tới Khám phá, mặc định là danh sách người, dù album cha nằm ngay trong URL ảnh. [Xử lý cuộn](../apps/web/src/components/AppLayout.tsx#L19) · [Đích dự phòng](../apps/web/src/components/PageNavigation.tsx#L5)

<a id="tao"></a>

## 02 · Từ chọn ảnh trên máy đến khi khách xem được tác phẩm

### P01 · Cao · UI · Có ảnh xem trước nhưng chưa có gì được giữ lại khi rời trang

Vào `/portfolio/new`, nhập tên, chọn 12 tệp mẫu, mở ảnh đầu và nhập “Đà Lạt”. Tải lại trước khi bấm “Tạo bản nháp và tải ảnh”. Tên trở về rỗng, số thumbnail từ 12 về 0, chú thích không còn. “Tạo bản nháp” là một hành động phải bấm. Việc đã thấy ảnh, chọn thể loại và nhập từng mô tả chưa tạo điểm lưu nào. Lỗi đặc biệt tốn công với lô đã phân loại thủ công. Phép thử này chưa gửi tệp lên máy chủ.

[Trước khi tải lại](kiem-tra-luong-2026-12-13/lo-anh.png) · [State tạo bộ](../apps/web/src/pages/PortfolioCreatePage.tsx#L36) · [Vòng đời tệp](../apps/web/src/features/catalog/PortfolioUpload.tsx#L22)

### P02 · Cao · Mã · Tải xong vẫn chưa hoàn thành việc đăng

| Điểm người chụp vừa tới | Thao tác hoặc thông tin hiện ra | Khoảng trống trong luồng |
|---|---|---|
| Tác phẩm | Tạo bộ ảnh | Chưa thấy ngay danh sách album trên màn 375 px. |
| Tạo bộ | Tên, thể loại, mô tả, thêm ảnh, tạo nháp và tải ảnh | Chỉ có trạng thái nháp ở bước tạo, kể cả đã chuẩn bị xong mọi ảnh. |
| Trình sửa sau khi tải | Số ảnh, trạng thái, thêm ảnh, cài đặt album | Việc chuyển sang công khai nằm sau cài đặt, cùng chỗ đổi tên và xóa. |
| Cài đặt | Đổi hiển thị rồi lưu | Thợ phải hiểu sự khác nhau giữa đã tải, đã lưu và khách đã thấy. |
| Tạo từ gói dịch vụ | Lưu album mẫu, chọn album trong gói, lưu gói | Gói và album có trạng thái riêng. Dòng nhắc yêu cầu trở lại Tác phẩm để đăng album. |

Ngay cả lô thành công cũng còn ít nhất ba thao tác ở trình sửa để công bố, gồm mở cài đặt, đổi trạng thái và lưu. Từ gói dịch vụ còn có một lần chuyển khu vực để tìm lại bộ vừa gắn. [Trang tạo](../apps/web/src/pages/PortfolioCreatePage.tsx#L40) · [Cài đặt](../apps/web/src/pages/PortfolioPage.tsx#L98) · [Album mẫu](../apps/web/src/features/catalog/ProviderForms.tsx#L279) · [Lời nhắc](../apps/web/src/locales/site.ts#L106)

**P03 · Vừa · UI · Chọn tệp bị xếp sau phần khai báo ngay cả khi ảnh là việc chính.** Ở desktop 1.440 × 900, form đầu tiên nằm ở y = 464, vùng thêm ảnh ở 705, nút tạo ở 803. Ở 375 px, vùng chọn ảnh ở 517, nút tạo ở 625. Riêng 320 × 640, nút còn nằm ngoài màn tại 689. Khung nét đứt rộng nhưng hành động hữu hình là nút nhỏ “Thêm ảnh”. Bộ chọn dùng input mở tệp, không thấy xử lý thả tệp trên cả khung. [Desktop](kiem-tra-luong-2026-12-13/tao-album-1440.png) · [Mobile](kiem-tra-luong-2026-12-13/tao-album-375.png) · [Bộ chọn](../apps/web/src/components/ui.tsx#L385)

**P04 · Vừa · UI + Mã · Càng nhiều ảnh, càng khó biết ảnh nào đã chỉnh.** Lô 12 tệp hiển thị 4 cột thumbnail khoảng 65 px ở 375. Tên tệp bình thường chỉ lộ ở phần chi tiết ảnh đang chọn. Không có trạng thái riêng phân biệt ảnh đã viết mô tả, đã phân loại hoặc chưa xem. Mẫu dùng cùng ảnh để thử trường hợp các khung trông giống nhau. Với một loạt ảnh liên tiếp, thay đổi duy nhất dễ nhận ra là viền ảnh đang chọn. [Lô 12 ảnh](kiem-tra-luong-2026-12-13/lo-anh.png) · [Điều kiện hiện tên](../apps/web/src/features/catalog/PortfolioUpload.tsx#L155)

**P05 · Vừa · Mã · Nhập thông tin chung lặp lại cho từng ảnh.** Mỗi ảnh khởi tạo chú thích rỗng, nguồn “Ảnh chụp”, không nhãn. Để gắn cùng một nhãn cho 12 ảnh qua màn tạo, riêng việc chọn từng thumbnail và mở phần nhãn đã là 24 lượt bấm khi danh sách nhãn có dữ liệu. Chưa tính mở nhóm nhãn, chọn nhãn và cuộn xuống form bên dưới lưới. Mở ảnh khác tạo lại form theo ID, mất từ khóa đang lọc nhãn. [Giá trị mặc định](../apps/web/src/features/catalog/PortfolioUpload.tsx#L69) · [Thông tin ảnh](../apps/web/src/features/catalog/PhotoFields.tsx#L18) · [Tìm nhãn](../apps/web/src/features/catalog/TagPicker.tsx#L17)

**P06 · Vừa · Mã · Bìa phụ thuộc thứ tự nhận tệp.** Mỗi đợt chọn nối vào cuối, thứ tự được gán trước khi tải. Truy vấn chọn ảnh đầu còn hiển thị làm bìa. Trong các màn tạo, cài đặt và sửa ảnh, không thấy thao tác đặt bìa hay sắp xếp lại. Nếu ảnh đầu lỗi rồi thử lại thành công, nó có thể thay thế bìa người chụp vừa thấy. [Thứ tự](../apps/web/src/features/catalog/PortfolioUpload.tsx#L64) · [Bìa](../apps/api/src/repositories/catalog.ts#L823) · [Thao tác từng ảnh](../apps/web/src/features/profiles/PhotoGallery.tsx#L75)

**P07 · Cao · Mã · Tệp không hợp lệ được phát hiện muộn.** Nút tạo kiểm tra thông tin album và độ dài chú thích. Kiểm tra MIME và 50 MB nằm ở bước upload sau khi đã tạo hàng album. Máy chủ còn giới hạn 40 triệu pixel. Ví dụ tệp JPEG 8.000 × 6.000 nhỏ hơn 50 MB vẫn vượt trần điểm ảnh, trong khi dòng hướng dẫn chỉ nêu định dạng và dung lượng. Nếu toàn bộ lô lỗi, bản nháp rỗng có thể vẫn tồn tại. [Thứ tự lưu](../apps/web/src/pages/PortfolioCreatePage.tsx#L40) · [Kiểm tra trình duyệt](../apps/web/src/lib/api.ts#L139) · [Giới hạn API](../apps/api/src/services/media.ts#L42)

<a id="loi"></a>

### P08 · Cao · UI · Hai chỉ dẫn đối nghịch sau lỗi trùng ảnh

Giả lập một lần gắn ảnh thành công, một lần API trả 409 `duplicate_portfolio_image`. Màn hình hiển thị “1 ảnh”, “Số ảnh đã lưu 1”, tên tệp lỗi lặp hai lần và lời nhắc “Hãy chọn ảnh khác”. Nút chính là “Tải lại ảnh lỗi”. Cả nút thử lại lẫn đường “Mở bản nháp” đều nằm dưới mép màn lúc phản hồi xuất hiện. Trong triển khai, thử lại giữ đường dẫn tệp đã tải. Khi lý do là trùng, thao tác này vẫn kiểm tra cùng nội dung. Đây là kiểm tra phản ứng của giao diện với lỗi giả lập, chưa kiểm tra tỷ lệ API phát hiện đúng.

![Trạng thái lô lưu thành công một phần trên màn 375 px](kiem-tra-luong-2026-12-13/loi-anh.png)

[Chọn nhãn nút](../apps/web/src/pages/PortfolioCreatePage.tsx#L123) · [Tệp dùng lại](../apps/web/src/features/catalog/PortfolioUpload.tsx#L96) · [Thông báo](../apps/web/src/locales/vi.ts#L653)

**P09 · Vừa · Mã · Thanh tiến độ đạt đích trước khi biết kết quả.** Bộ đếm tăng trong `finally` cho cả lỗi. Ba tác vụ có thể chạy song song, số đếm là số đã xử lý, không chỉ ra ảnh nào thành công hoặc bao nhiêu byte còn lại. Sau đó còn chờ làm mới album rồi mới tách ảnh thành công. Một lô 12/12 vẫn có thể kết thúc với nhiều ảnh bị từ chối. [Bộ đếm](../apps/web/src/features/catalog/PortfolioUpload.tsx#L111) · [Giới hạn đồng thời](../apps/web/src/features/catalog/photo-batch.ts#L5)

**P10 · Cao · Mã · Rời màn khi đang tải có thể để lại album dở dang.** Liên kết “Quay lại” ở trang tạo vẫn hoạt động trong lúc form đang bận. Khi component đã tháo, tác vụ chưa bắt đầu có thể bỏ qua, còn những yêu cầu đã chạy có thể tiếp tục. Quay lại danh sách chỉ thấy kết quả đã lưu, không còn hàng đợi, chú thích của ảnh chưa xong hay danh sách ảnh cần thử lại. [Quay lại](../apps/web/src/pages/PortfolioCreatePage.tsx#L58) · [Kiểm tra còn ở màn](../apps/web/src/features/catalog/PortfolioUpload.tsx#L91)

**P11 · Vừa · Mã · Cùng “Xóa ảnh” nhưng hậu quả khác nhau.** Trong lô mới, nút chỉ bỏ tệp khỏi lựa chọn. Trong album mẫu của gói, nếu một phần đã gắn thành công thì nút có thể gọi DELETE ngay. Trong thư viện đã lưu lại có hộp xác nhận. Người dùng không biết thao tác nào chỉ bỏ lựa chọn, thao tác nào ảnh hưởng tới dữ liệu đã lưu. [Lô mới](../apps/web/src/features/catalog/PortfolioUpload.tsx#L83) · [Album gói](../apps/web/src/features/catalog/ProviderForms.tsx#L400) · [Album đã lưu](../apps/web/src/features/profiles/PhotoGallery.tsx#L80)

**P12 · Cao · Mã · Tạo album trong gói có thể ghi sai nguồn gốc và khó nhận diện ảnh lỗi.** Màn gói cho nhập chú thích và nhãn, không gửi trường nguồn gốc. Schema mặc định là ảnh chụp, kể cả với ảnh chỉnh ghép hoặc tạo bằng AI. Sau khi tải nhiều ảnh, mã chỉ lấy lỗi đầu tiên để hiển thị chung. Nếu đổi tên sau lần lỗi, lần thử sau tái sử dụng album đã tạo mà không cập nhật tên mới trong nhánh này. [Album trong gói](../apps/web/src/features/catalog/ProviderForms.tsx#L410) · [Mặc định](../packages/shared/src/business.ts#L269)

**P13 · Vừa · Mã · Trình sửa và trang khách cung cấp hai hình dung khác nhau về tác phẩm.** Bản chỉnh sửa có mô tả album ngay đầu trang. Bản công khai chỉ có tiêu đề, thể loại, số lượng và lưới. Phải mở chi tiết một ảnh mới gặp lại mô tả. Ảnh có thể mang thông tin nguồn, giấy phép, ê-kíp ở trang chi tiết, nhưng biểu mẫu chỉnh ảnh chỉ cho thao tác chú thích, loại ảnh và nhãn. [Hai cách hiển thị](../apps/web/src/pages/PortfolioPage.tsx#L85) · [Thông tin chi tiết](../apps/web/src/pages/PhotoDetailPage.tsx#L70) · [Trường sửa](../apps/web/src/features/catalog/PhotoFields.tsx#L22)

<a id="tim"></a>

## 03 · Từ câu tiếng Việt đến kết quả có thể dùng

### T01 · Cao · DB + Mã · “Thu hẹp tìm kiếm” có thể mở rộng kết quả

Đếm trên 1.196 ảnh công khai, chỉ tính nhãn còn hoạt động. Điều kiện nhiều nhãn ở truy vấn ảnh là khớp **ít nhất một** nhãn. Ô chọn thể hiện các nhãn cùng được đánh dấu nhưng không giải thích quan hệ này.

| Điều kiện nhãn | Số ảnh khớp | Điều người tìm dễ hiểu nhầm |
|---|---:|---|
| Tông ấm | 570 | Điểm xuất phát |
| Ánh sáng tự nhiên | 538 | Tập riêng của nhãn thứ hai |
| Chọn cả hai theo điều kiện hiện tại | 819 | Có thêm 249 ảnh không mang nhãn Tông ấm |
| Thực sự có đủ hai nhãn | 289 | 530 trong 819 ảnh chỉ có một trong hai |

Số liệu trên là phép đếm tập hợp theo liên kết nhãn, không phải số ảnh đã tải trong một lượt phân trang. [Hộp nhãn](../apps/web/src/features/catalog/TagFilterDialog.tsx#L23) · [Duyệt thường](../apps/api/src/repositories/catalog.ts#L945) · [Nhánh cloud](../apps/api/src/services/cloud-catalog.ts#L313) · [Có từ khóa](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L59)

### T02 · Cao · DB · Cụm có nhiều ý vẫn trả đủ một trang khi thiếu phần quan trọng nhất

Các phép thử gọi trực tiếp `search_portfolio_photos`, không truyền vector, sắp theo độ phù hợp, lấy 12 ảnh đầu, không lọc thành phố, chủ hay thể loại. Đối chiếu theo thứ tự ID, không dựa vào số kết quả đơn thuần.

| Câu tìm | Kết quả | Điều có thể kết luận |
|---|---|---|
| áo dài / ao dai | 12, cùng thứ tự, 5 album | Chưa tái hiện lỗi mất dấu với cặp này. |
| chân dung / chan dung / chân dung ở dạng Unicode tách dấu | 12, cùng thứ tự, 7 album | Ba cách nhập cho kết quả đồng nhất trong mẫu. |
| áo dài trắng Đà Lạt | 12, từ 5 album | Tên nơi gõ trong câu không kích hoạt bộ lọc thành phố. |
| ảnh cưới ban đêm | 12, trong đó 11 thuộc thể loại cưới | Không kết quả nào có từ độc lập “đêm” sau chuẩn hóa trong chú thích, tên album, mô tả, tên chủ, mã thể loại hay từ vựng nhãn đang hoạt động. |
| xyzkhongtontai | 0 | Từ kiểm soát không khớp. |
| chụp ảnh xyzkhongtontai | 12, từ 4 album | Chỉ thêm từ phổ biến đã lấp đầy trang dù từ kiểm soát vẫn không khớp. |

Không có chữ “đêm” chưa chứng minh ảnh chụp ban ngày. Vấn đề xác minh được là **kết quả không giải thích phần nào của câu đã khớp**. SQL cho qua khi có ít nhất một từ khớp hoặc chuỗi nằm trong phần chú thích và tên. Khách không phân biệt ảnh có đầy đủ ý với ảnh chỉ khớp thể loại. [Chấm điểm](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L99) · [Thẻ chỉ hiện hình](../apps/web/src/features/catalog/PhotoDiscoveryGrid.tsx#L99)

**T03 · Cao · Mã · Tìm “phong cách” từ đầu trang mặc định đi tìm tên người.** Placeholder ghi “Tên, email liên hệ hoặc phong cách”. Gõ “ánh sáng tự nhiên” từ trang chủ đi đến danh sách nhà cung cấp. Nhánh từ khóa thường đọc tên hiển thị và tên tài khoản. Tập phong cách hiện trên thẻ không nằm trong điều kiện này. Ngay tại trang ảnh, ô đầu trang còn gợi ý người trong khi ô bên trong tìm ảnh. [Nội dung](../apps/web/src/locales/vi.ts#L127) · [Điều hướng](../apps/web/src/components/UserSearch.tsx#L32) · [Điều kiện tên](../apps/api/src/repositories/catalog.ts#L100)

**T04 · Vừa · Mã · Thẻ có các nhãn giống nhau nhưng đích bấm khác nhau.** “Chân dung” và phong cách cùng mang lớp `card-tag`. Thể loại là liên kết tới toàn bộ ảnh thuộc thể loại, không giữ điều kiện chỉ xem tác giả này. Phong cách là chữ không có hành động. Trong trang ảnh chi tiết, các chip nhãn cũng chỉ là chữ. Khách bấm nhãn vì muốn thấy thêm tác phẩm tương tự của người đang xem có thể rời hẳn hồ sơ. [Nhãn trên thẻ](../apps/web/src/features/catalog/ProviderCard.tsx#L96) · [Nhãn trên ảnh](../apps/web/src/pages/PhotoDetailPage.tsx#L60)

**T05 · Cao · Mã · Đổi loại kết quả làm mất một số điều kiện và âm thầm giữ một số khác.** Điền giá, áp dụng, chọn Phong cách. Giá và sao vẫn trên URL nhưng biến mất khỏi tiêu chí gửi tìm ảnh và số đếm. Quay lại tìm người, chúng có hiệu lực lại. Ngược lại, nhãn ảnh và cách sắp xếp bị xóa khi đổi chế độ. Từ khóa đang gõ dở có thể mất khi URL thay đổi vì màn lấy lại giá trị đã áp dụng. Lỗi này khác với việc gửi từ khóa và giá cùng một lần, hai ô hiện dùng chung hàm áp dụng. [Đổi tab](../apps/web/src/pages/DiscoverySearchPage.tsx#L121) · [Khởi tạo lại](../apps/web/src/pages/DiscoverySearchPage.tsx#L20)

**T06 · Vừa · Mã · Bộ lọc đã đóng vẫn có thể thay đổi lần tìm kế tiếp.** Trên mobile, mở “Thu hẹp tìm kiếm”, sửa giá rồi thu lại mà chưa áp dụng. Nút đếm tiêu chí lấy từ URL cũ. Lần tiếp theo bấm tìm trong ô bên trên, hàm gửi cả giá nháp đang ẩn. Người dùng chỉ nhìn thấy thao tác đổi từ khóa. [Biến nháp và số đếm](../apps/web/src/pages/DiscoverySearchPage.tsx#L38) · [Nút thu gọn](../apps/web/src/pages/DiscoverySearchPage.tsx#L220)

**T07 · Vừa · Mã · “Đóng” hộp nhãn không có một ý nghĩa thống nhất.** Trang thể loại cập nhật URL và truy vấn ngay từng lần đánh dấu. Khám phá giữ trong bản nháp tới khi tìm hoặc áp dụng. Với 5 nhãn, một bên có thể tạo 5 lần chuyển trạng thái lịch sử trình duyệt, bên còn lại vẫn thấy danh sách cũ sau khi đóng. [Thể loại](../apps/web/src/pages/GenrePage.tsx#L135) · [Khám phá](../apps/web/src/pages/DiscoverySearchPage.tsx#L238)

**T08 · Vừa · DB + Mã · Bộ lọc của khách khó tra hơn bộ chọn của người đăng.** DB có 154 nhãn hoạt động, trong đó 145 nhãn ngoài nhóm genre, 2 thiếu tên Việt, 3 trong số 145 chưa có bất kỳ liên kết ảnh nào. Hộp tìm ảnh chia nhóm rồi trải nút, tối đa 10 nhãn, không có ô gõ, số ảnh khớp hay lý do các lựa chọn còn lại bị khóa. Khi upload lại có ô gõ tìm theo tên và bí danh, giới hạn 20. Việc cùng một từ nằm ở đâu phụ thuộc màn đang dùng. [Bộ lọc](../apps/web/src/features/catalog/TagFilterDialog.tsx#L18) · [Bộ chọn tác giả](../apps/web/src/features/catalog/TagPicker.tsx#L17)

**T09 · Vừa · Mã · Giới hạn câu tìm và xử lý tiếng Việt thay đổi theo đường vào.** Phong cách trong Khám phá nhận 100 ký tự, trang thể loại và schema tìm ảnh nhận 120. Ô đầu trang dùng bộ gợi ý người, bỏ ký tự @ ở đầu cho gợi ý, trong khi submit lấy chuỗi đang nhập. Tìm tên công khai có chuẩn hóa tiếng Việt, tìm người để mời vào studio ở nhánh SQL chỉ chuyển chữ thường. Tên “Đức” và “duc” có thể khớp ngoài danh bạ nhưng hụt ở màn mời. [Độ dài](../apps/web/src/pages/DiscoverySearchPage.tsx#L143) · [Ô thể loại](../apps/web/src/pages/GenrePage.tsx#L108) · [Gợi ý](../apps/web/src/components/AccountLookup.tsx#L67) · [Mời thành viên](../apps/api/src/repositories/catalog.ts#L376)

**T10 · Vừa · DB · Ký tự không có nghĩa lại tìm ra gần hết danh bạ.** Gọi riêng hàm `search_provider_names('!!!')` bằng kết nối kiểm tra nhận 40 hàng, trong khi view `providers` có 42 hàng. Hàm kiểm độ dài trước chuẩn hóa, sau đó dò chuỗi đã chuẩn hóa bên trong tên. Đây là kết quả hàm DB, chưa áp phân trang và phạm vi nhìn thấy của một khách cụ thể. [Hàm tên](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L142)

**T11 · Cao · DB + Mã · Tìm theo nội dung hình ảnh có độ phủ lệch về nguồn nhập cũ.** Trong 1.196 ảnh công khai có 994 ảnh có vector, khoảng 83,1%. Cả 6 ảnh không có `dataset_key` đều không có vector. 202 ảnh còn lại chỉ có thể cạnh tranh qua văn bản trong lần tìm kết hợp này. Mẫu 6 ảnh nhỏ, nhưng đúng nhóm cần quan sát khi demo tự đăng rồi tự tìm. Các ảnh không có vector vẫn có thể xuất hiện nhờ tên, thể loại, mô tả hoặc nhãn. [Điều kiện khớp vector](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L111) · [Thao tác gắn ảnh mới](../apps/api/src/services/catalog.ts#L558)

**T12 · Vừa · Mã · Có vector và không có vector đều dùng một nhãn “độ phù hợp”.** Nhánh ngữ nghĩa lấy tối đa 200 hàng gần nhất theo thứ hạng, không có ngưỡng tương đồng tối thiểu ở đoạn truy vấn này. Khi bộ mã hóa lỗi hoặc không cấu hình, web vẫn nhận cùng cấu trúc kết quả nhưng chỉ còn tìm chữ. Không có tín hiệu nào giải thích vì sao cùng câu cho danh sách khác. [Mã hóa](../apps/api/src/services/photo-search.ts#L14) · [Gộp thứ hạng](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L112)

**T13 · Vừa · Mã + DB · Sắp theo tên thực chất là sắp chú thích ảnh.** Truy vấn dùng caption, không dùng tên album, tên tệp hay tác giả. Có 95 ảnh công khai có caption trống. Thẻ lưới lại không trình bày chú thích thành một dòng tên để đối chiếu. Người dùng khó kiểm tra vì sao hai ảnh đứng cạnh nhau hoặc tìm lại một album theo tên. [Thứ tự duyệt](../apps/api/src/repositories/catalog.ts#L952) · [Thứ tự tìm](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L124)

<a id="dat"></a>

## 04 · Hồ sơ, trao đổi, lịch chụp, dự án và studio

### B01 · Cao · Mã · Nội dung đang hỏi và giờ sắp đặt có thể lệch nhau

Một khách đang viết dở câu hỏi cho giờ A, chưa gửi, rồi quay về hồ sơ hỏi giờ B. Web ghi giờ B vào bộ nhớ của tab trước khi kiểm tra nháp tin nhắn. Nếu nháp đã có chữ hoặc tệp, nội dung cũ được giữ. Mở đặt chụp từ chat sẽ đọc giờ B nếu còn trong tương lai, dù khách đang đọc câu hỏi giờ A. Điều này cũng có thể xảy ra nếu chưa gửi câu hỏi về B. [Lưu giờ và giữ nháp](../apps/web/src/pages/ProviderPage.tsx#L55) · [Đọc giờ cho form](../apps/web/src/features/messaging/ConversationActions.tsx#L42)

**B02 · Cao · Mã · Khung giờ kết thúc và thể loại được hỏi không phải ràng buộc của đơn.** Câu chat có cả giờ đầu, giờ cuối và thể loại nếu có. Dữ liệu chuyển tiếp chỉ là giờ bắt đầu. Giờ kết thúc được tính từ gói và số lượng. Chẳng hạn hỏi 9–10 giờ rồi chọn gói 120 phút sẽ sinh khoảng 9–11 giờ. Trong form không có đối chiếu với mốc 10 giờ vừa hỏi. Việc có được máy chủ chấp nhận còn phụ thuộc lịch thật. [Tin nhắn](../apps/web/src/pages/ProviderPage.tsx#L58) · [Tính thời lượng](../apps/web/src/features/booking/BookingForm.tsx#L87)

**B03 · Vừa · Mã · Khách đang làm một dự án dễ mất bối cảnh nếu rẽ qua chat.** Nút đặt trực tiếp trên hồ sơ mang theo `project`. Nhánh hỏi qua đăng nhập chỉ mang ý định liên hệ, mốc giờ và thể loại. Form trong chat nhận gói, báo giá và giờ nhưng không có đối tượng dự án từ trang trước. Với hai dự án cùng người chụp, khách phải nhận ra mình đang đặt cho dự án nào rồi chọn lại. [Hai lối vào](../apps/web/src/pages/ProviderPage.tsx#L118) · [Form hội thoại](../apps/web/src/features/messaging/ConversationActions.tsx#L121)

**B04 · Cao · Mã · Đổi dự án giữa lúc tải ảnh tham khảo có nguy cơ gửi nhầm.** Chọn A, tải ảnh tham khảo rồi đổi sang B khi mạng còn chậm. Bộ chọn dự án không bị khóa bởi tác vụ tải. Lúc ảnh A về, callback nối đường dẫn vào danh sách đang có của form, lúc này thuộc B. Nhánh đổi dự án thông thường đã thay danh sách cũ, rủi ro ở đây nằm ở tác vụ chưa kết thúc. [Gắn kết quả về muộn](../apps/web/src/features/booking/BookingForm.tsx#L151) · [Chuyển dự án](../apps/web/src/features/booking/BookingForm.tsx#L292) · [Khóa nút gửi](../apps/web/src/features/booking/BookingForm.tsx#L426)

**B05 · Vừa · Mã · Chuyển dự án vừa xóa phần mới nhập vừa giữ phần của buổi trước.** Tên, ý tưởng và ảnh tham khảo bị thay bằng dữ liệu dự án vừa chọn. Lời nhắn, số người, số lượng, giờ và dịch vụ bổ sung vẫn còn. Nội dung chỉnh tay ở dự án A không có nháp riêng theo lần đổi trong dropdown. Khóa nháp căn theo dự án ban đầu được truyền vào form. [Khóa nháp](../apps/web/src/features/booking/BookingForm.tsx#L77) · [Đổi lựa chọn](../apps/web/src/features/booking/BookingForm.tsx#L295)

**B06 · Cao · Mã · Ước tính có thể thấp hơn các lựa chọn đang lưu.** Nếu nháp có dịch vụ bổ sung, ID được khôi phục ngay. Trong lúc truy vấn dịch vụ bổ sung đang chạy hoặc lỗi, tổng cộng lấy danh sách rỗng để tính, trong khi payload vẫn mang các ID đã chọn. Nút gửi chỉ kiểm tra quá trình gửi và upload ảnh ở điểm này. Có một khoảng thời gian người dùng nhìn giá gốc nhưng form vẫn giữ phần bổ sung. Chưa kết luận máy chủ thu sai. [Giá](../apps/web/src/features/booking/BookingForm.tsx#L125) · [Dữ liệu gửi](../apps/web/src/features/booking/BookingForm.tsx#L187) · [Nút cuối](../apps/web/src/features/booking/BookingForm.tsx#L425)

**B07 · Vừa · Mã · Chọn gói khi đã có nhu cầu cụ thể vẫn cần nhớ thông tin từ trang trước.** Nếu không đi từ một gói cụ thể, màn chọn chỉ liệt kê tên, giá và đơn vị. Thời lượng, số ảnh, hạn trả và số lần chỉnh không nằm trong dòng chọn. Không có gói thì chỉ có thông báo tại khu vực đó. Mở báo giá cũ đã bị thay thế hoặc đã đặt gặp thông báo không tìm thấy chung. [Lựa chọn gói và báo giá](../apps/web/src/pages/BookingRequestPage.tsx#L29)

**B08 · Vừa · Mã · Gửi yêu cầu xong đến một tab không tồn tại.** Nhánh ngoài chat điều hướng tới `/projects/{id}?tab=booking`. Trang dự án chỉ có details, photos, settings và chuyển riêng messages. Giá trị booking rơi về Chi tiết. Thông tin lịch ở dưới ghi chú dự án nếu có. Khách vừa gửi không tới một trạng thái xác nhận riêng có thể mở lại bằng đúng link này. [Đích sau gửi](../apps/web/src/features/booking/BookingForm.tsx#L179) · [Tab dự án](../apps/web/src/pages/ProjectPage.tsx#L30)

**B09 · Vừa · Mã · Chọn trạng thái lịch chỉ thay một nửa màn hình.** Lịch tháng nhận toàn bộ bản ghi và loại lịch hủy, từ chối. Danh sách dưới dùng bộ lọc riêng. Khi chọn “Đã hủy”, phía trên vẫn là các buổi chưa hủy, phía dưới chỉ có buổi đã hủy. Chọn tháng cũng không giới hạn danh sách dưới theo tháng. Người đối chiếu một ngày dễ đọc nhầm phạm vi. [Lịch và danh sách](../apps/web/src/pages/BookingsPage.tsx#L42) · [Điều kiện lịch](../apps/web/src/features/booking/BookingCalendar.tsx#L59)

**B10 · Vừa · UI + Mã · Hướng sắp xếp thay đổi khi lọc, bộ lọc ở rất xa đầu trang.** Mặc định lịch tương lai gần nhất đứng trước. Chọn một trạng thái thì sắp ngày bắt đầu giảm dần, buổi xa nhất có thể đứng đầu. Bộ lọc đặt sau lịch tháng. Ở 375 px, ngay tên tháng đã gần đáy màn và toàn trang mẫu không có buổi nào vẫn dài 1.837 px. [Ảnh lịch](kiem-tra-luong-2026-12-13/lich-375.png) · [Sắp xếp mặc định](../apps/web/src/features/booking/booking-schedule.ts#L5) · [Khi lọc](../apps/web/src/pages/BookingsPage.tsx#L46)

**B11 · Vừa · Mã · Đang xem tài nguyên studio hoặc phần giao ảnh, mở lại link về tab đầu.** Màn dự án có URL theo tab. Chi tiết lịch dùng state mặc định brief, studio dùng state cục bộ cho dashboard, nhóm, dịch vụ, tài nguyên. Cộng sự được gửi link đến đúng lịch vẫn chưa biết người gửi đang chỉ phần nào. [Màn lịch](../apps/web/src/pages/BookingsPage.tsx#L111) · [Màn studio](../apps/web/src/pages/StudioPage.tsx#L331)

**B12 · Cao · Mã · Số liệu studio trông như số thật cả khi chưa tải được.** Số lịch, số hoàn thành, giá trị hoàn thành mặc định 0 cạnh thông báo tải hoặc lỗi. Tab tài nguyên duyệt qua `resources.data?.map`. Trong tình huống mạng yếu, người quản lý dễ hiểu nhầm là chưa có hoạt động hoặc chưa có tài nguyên để phân công. [Số liệu](../apps/web/src/pages/StudioPage.tsx#L402) · [Tài nguyên](../apps/web/src/pages/StudioPage.tsx#L656)

**B13 · Vừa · Mã · Tin đã xuất hiện nhưng chưa thể viết tiếp.** Composer bị vô hiệu hóa khi đang gửi. Khách thường gửi nhiều tin ngắn liên tiếp về giờ, địa điểm, trang phục. Từng lượt đều bị chặn bởi thời gian phản hồi máy chủ. Dấu đọc hội thoại lưu trên trình duyệt, nên đọc trên điện thoại có thể chưa làm mất chấm báo ở máy tính. [Ô soạn](../apps/web/src/features/messaging/MessageComposer.tsx#L60) · [Đã đọc](../apps/web/src/features/messaging/readState.ts#L22)

**B14 · Vừa · Mã · Chọn đúng thông báo rồi vẫn phải tìm lại.** Từng dòng của chuông đều dẫn tới `/notifications`, giống liên kết xem tất cả. Đến trang danh sách mới có đích gắn lịch hoặc studio. Thao tác đọc là đọc tất cả, mở từng dòng không đổi dấu đọc ở đoạn này. Người có nhiều yêu cầu cùng ngày dễ mất dấu thông báo ban đầu. [Chuông](../apps/web/src/components/NotificationBell.tsx#L70) · [Trang thông báo](../apps/web/src/pages/NotificationsPage.tsx#L66)

<a id="duyet"></a>

## 05 · Chọn ảnh, gom nhóm, so sánh và gửi góp ý

### G01 · Cao · UI · Một điểm đánh dấu ở ảnh trước làm khóa cả bộ

1. Dùng dự án mẫu có 20 ảnh, hạn mức 20, vòng chọn đầu tiên. Khi đã chọn đủ, “Gửi ảnh và nhận xét” dùng được ngay trên màn chọn.
2. Bấm “Tiếp tục đánh dấu ảnh”, chạm vào ảnh số 1 để đặt ghim, chưa nhập ghi chú rồi bấm “Ảnh tiếp”.
3. Tới ảnh 2, nút gửi bị vô hiệu hóa. Không có cảnh báo trong vùng nội dung, không có dấu nhận diện ảnh 1 đang thiếu gì. Ô “Góp ý chung” trước mặt vẫn trống và hợp lệ.
4. Tải lại trong cùng tab vẫn ở 2/20. Vị trí được giữ, đồng thời người dùng vẫn bị mắc ở trạng thái khó hiểu.

Điều kiện hợp lệ kiểm tra tất cả ghim và giới hạn 1.000 ký tự của mọi ghi chú đang tính. Màn chỉ hiển thị một ảnh. Một lượt chạm nhầm khi đang rê ngón trên ảnh cũng có thể tạo tình huống này nếu trình duyệt phát sự kiện click. [Màn ảnh 2](kiem-tra-luong-2026-12-13/ghim.png) · [Kiểm tra toàn bộ](../apps/web/src/features/booking/GalleryPanel.tsx#L141) · [Điều kiện gửi](../apps/web/src/features/booking/GalleryPanel.tsx#L495)

**G02 · Vừa · UI + Mã · “Tiếp tục” và “Gửi” cùng có hiệu lực nhưng kết quả rất khác.** Chọn đủ 20 ảnh đã có thể gửi ngay. Nút Gửi vẫn hiện khi mới chú thích ảnh 1/20 dù các ảnh sau chưa được xem ở bước này. Cùng lúc có điều hướng ảnh tiếp cả phía trên lẫn dưới. Người muốn xem lại ghi chú toàn bộ trước khi gửi chỉ có thể lần từng ảnh, không thấy tổng hợp ảnh nào đã ghi chú. [Các nút](../apps/web/src/features/booking/GalleryPanel.tsx#L459) · [Ảnh hiện hành](../apps/web/src/features/booking/GalleryPanel.tsx#L167)

**G03 · Cao · Mã · Đổi lựa chọn có thể loại ghi chú khỏi lần gửi mà chữ vẫn nằm trong nháp.** Viết góp ý cho A, quay lại chọn ảnh, bỏ A, thay bằng B. Chỉ ghi chú của các ảnh còn chọn được đưa vào payload. Bản nháp vẫn có thể chứa chữ của A để hiện lại khi chọn lại. Người dùng có thể tưởng chữ đã xóa hẳn hoặc tưởng nhận xét vẫn đi cùng bộ. [Lọc góp ý](../apps/web/src/features/booking/GalleryPanel.tsx#L132) · [Quay lại chọn](../apps/web/src/features/booking/GalleryPanel.tsx#L465)

**G04 · Vừa · UI + Mã · So sánh trên điện thoại buộc ghi nhớ chi tiết.** Thử bấm từ ảnh 3 trong nhóm 3 tấm. Hộp mở đúng ảnh 3 ở A và lấy ảnh 1 làm B. Chỉ một ảnh hiện tại 375 px. Nút ghi “Ảnh B” trong khi nhãn dưới thanh zoom ghi “Ảnh A”. Một nhãn chỉ đích chuyển, một nhãn chỉ trạng thái. Khi phóng lên 3×, ảnh phóng giữa khung bị cắt, không có thao tác kéo riêng đến mắt hoặc chi tiết sát mép. [Hộp so sánh](kiem-tra-luong-2026-12-13/so-sanh.png) · [Điều khiển](../apps/web/src/features/booking/PhotoComparison.tsx#L30) · [Ẩn một ảnh](../apps/web/src/features/booking/proofing-groups.css#L330)

**G05 · Vừa · UI · Hành động chọn ảnh có thể chìm dưới mép hộp.** Với ảnh dọc trong phép thử tối 375 × 812, nút “Bỏ chọn” nằm sát mép và chỉ lộ một phần chiều cao. Khung ảnh chiếm phần lớn hộp. Đổi qua lại giữa ảnh dọc và ngang làm vị trí thao tác phụ thuộc kích thước ảnh. [Ảnh dọc](kiem-tra-luong-2026-12-13/so-sanh-toi.png) · [Ảnh ngang](kiem-tra-luong-2026-12-13/so-sanh.png)

**G06 · Vừa · Mã · Đã phân nhóm nhưng chưa giảm số ảnh phải duyệt.** Mỗi ảnh vẫn là một thẻ riêng. Nút So sánh lặp trên từng tấm, không chỉ ra nhóm có bao nhiêu tấm hay trải từ đâu tới đâu. Trang đầu cắt ở 48 ảnh, trong khi danh sách ứng viên của hộp so sánh được dựng từ toàn bộ ảnh hiện có. Một ảnh chưa hiện ở lưới có thể đã xuất hiện trong bộ chọn so sánh. [Tạo nhóm](../apps/web/src/features/booking/GalleryPanel.tsx#L162) · [Lưới](../apps/web/src/features/booking/GalleryPanel.tsx#L334) · [Tải thêm](../apps/web/src/features/booking/GalleryPanel.tsx#L444)

**G07 · Vừa · Mã · Ranh giới nhóm phụ thuộc thứ tự, không diễn đạt ý định người chụp.** Mẫu ảnh 9 × 8 được so bằng tỷ lệ khung, 64 so sánh sáng tối ngang, chênh lệch màu. Nếu A gần B, B gần C nhưng A xa C, nhóm đầu có thể là A–B hoặc C–B tùy thứ tự. Mọi thành viên phải khớp nhau và nhóm đầu phù hợp được chọn. Không có thao tác tách, nhập hay ghi đè nhóm trong màn duyệt. Chưa có bộ đáp án do thợ gán để suy ra tỷ lệ ghép nhầm. [Thuật toán](../apps/api/src/services/gallery-groups.ts#L10)

**G08 · Vừa · Mã · Chi tiết quyết định chọn ảnh là chi tiết bị bỏ khi gom nhóm.** Nháy mắt, nét môi, người đứng ở nền hoặc vật cầm tay có thể khác dù bố cục và màu ở 72 điểm gần như nhau. Một ảnh crop khác tỷ lệ hoặc đổi tông của cùng khoảnh khắc có thể bị tách. Nhóm tự động ở đây biểu thị sự gần nhau theo tín hiệu thị giác thô. Nhóm cũng chỉ có nút so sánh lúc được chọn ảnh, không xuyên suốt vòng xem bản chỉnh. [Ngưỡng](../apps/api/src/services/gallery-groups.ts#L27) · [Điều kiện hiện So sánh](../apps/web/src/features/booking/GalleryPanel.tsx#L397)

**G09 · Cao · Mã · Drive và preview dùng hai cách đếm ảnh khác nhau.** Ảnh tải vào web được chọn bằng ID, ảnh từ Drive phải mở thư mục rồi chép tên từng dòng vào đúng nguồn. Tổng được cộng thẳng. Hai tệp cùng tên ở hai nguồn hoặc ảnh có chú thích trùng tên tệp có thể tạo cảnh báo, nhưng cờ cảnh báo không trực tiếp khóa nút. Ngược lại, một ảnh có hai cách đặt tên vẫn có thể tính thành hai suất. Không thấy đối chiếu nội dung Drive trong màn này. [Tên, quota và cảnh báo](../apps/web/src/features/booking/GalleryPanel.tsx#L107) · [Ô nhập](../apps/web/src/features/booking/GalleryPanel.tsx#L283)

**G10 · Vừa · Mã · Thao tác xóa ảnh xem thử ít bảo đảm hơn xóa tác phẩm.** Khi ảnh của vòng hiện tại đủ điều kiện, biểu tượng thùng rác gọi tác vụ xóa ngay. Không có bước xác nhận tại nút như trong editor portfolio. Một người quản lý cả hai thư viện dễ mang kỳ vọng thao tác của màn kia sang. [Xóa preview](../apps/web/src/features/booking/GalleryPanel.tsx#L406) · [Xóa portfolio](../apps/web/src/features/profiles/PhotoGallery.tsx#L80)

<a id="phien"></a>

## 06 · Đăng nhập, mất phiên và mức độ giữ lại công việc

### A01 · Cao · UI · Lời giải thích hết phiên nằm ngoài màn đầu

Ở `/auth?reauth=1&next=%2Fportfolio%2Fnew` trên 375 × 812, dòng “Phiên đăng nhập đã kết thúc…” bắt đầu ở y = 1.046 và cao 61 px. Màn đầu có nút đăng nhập, tạo tài khoản ở header, tìm kiếm, menu, lời giới thiệu và link Khám phá. Người bị gián đoạn chưa biết mình vừa bị đưa đi đâu. Đây là đo màn tái đăng nhập qua URL, không phải lần quan sát token thật tự hết hạn.

[Trạng thái khi vừa vào](kiem-tra-luong-2026-12-13/phien.png) · [Thứ tự các khối](../apps/web/src/pages/AuthPage.tsx#L172)

**A02 · Cao · UI · Người đăng ký từ một tác vụ khác phải cuộn xa mới chạm được form.** Trên 375 px, form bắt đầu tại y = 1.046, nút tạo tài khoản ở 1.597. Ở 320 px lần lượt là 1.171 và 1.744. Ở 1.440 × 900, nút vẫn dưới mép màn tại y = 973. Bàn phím ảo chưa mở trong phép đo này. [Đăng ký](kiem-tra-luong-2026-12-13/dang-ky-375.png)

**A03 · Cao · Mã · Chọn nhầm nút đăng nhập ở đầu trang có thể làm mất đường trở lại.** Thông báo ở dưới, trong khi nút đăng nhập phía trên chỉ dẫn tới `/auth`. Bấm lại từ màn có `reauth` và `next` khi không còn session sẽ bỏ cả hai tham số. Cùng điều này xảy ra khi chủ động đăng nhập từ header một trang ảnh. Ở trang đang gắn `project`, bối cảnh dự án cũng không được truyền theo đường này. [Header](../apps/web/src/components/AppLayout.tsx#L68) · [Đích sau đăng nhập](../apps/web/src/pages/AuthPage.tsx#L41)

**A04 · Cao · Mã · Mất session, 401 và lỗi mạng đưa ra các trải nghiệm khác nhau.** Guard chuyển sang đăng nhập lại nếu SDK trả phiên rỗng và còn ghi nhớ tab từng hoạt động. 401 của hồ sơ có thể hiện liên kết đăng nhập lại. Lỗi hồ sơ khác hiển thị thử lại. API thử làm mới với lý do `invalid_session` theo điều kiện, không lặp lại mọi 401. Một tab mới đã mất tín hiệu hoạt động có thể giống người chưa từng đăng nhập. Chưa có log xuyên phiên để xác định tần suất hay nguyên nhân tự đăng xuất. [Guard](../apps/web/src/lib/auth.tsx#L46) · [Request](../apps/web/src/lib/api.ts#L62) · [Màn hết phiên](../apps/web/src/components/SessionExpired.tsx#L5)

**A05 · Vừa · Mã · Khôi phục mật khẩu cắt đứt mục tiêu ban đầu.** Chuyển chế độ trong form có giữ next khi còn trên trang. Email đặt lại mật khẩu trỏ tới `/reset-password` và sau khi đổi xong đi Cài đặt. Người đi từ đặt lịch hoặc đang so ảnh không còn được dẫn trở lại công việc. Lỗi callback cũng có lối về đăng nhập thiếu next. [Điểm đến](../apps/web/src/pages/AuthPage.tsx#L53) · [Gửi email](../apps/web/src/pages/AuthPage.tsx#L101) · [Callback](../apps/web/src/pages/AuthPage.tsx#L198)

**A06 · Cao · Mã + UI · Cùng một web nhưng khả năng khôi phục phụ thuộc đúng loại thao tác và đúng tab.**

| Nội dung đang làm | Nơi giữ trạng thái | Khoảng trống khi quay lại |
|---|---|---|
| Nhập tên, chọn tệp và sửa ảnh trước lần lưu | State của form và URL tạm của trình duyệt | Mất khi tải lại, đã tái hiện với 12 tệp. |
| Đơn đặt chụp | sessionStorage theo tài khoản, gói hoặc báo giá, dự án và giờ ban đầu | Đổi đường vào, đóng tab hoặc chuyển thiết bị có thể không gặp lại nháp. |
| Chọn ảnh, ghim, nhận xét | sessionStorage theo tài khoản, booking và vòng | Cùng tab giữ cả ghim chưa hợp lệ. Thiết bị khác không thấy thay đổi chưa gửi. |
| Câu hỏi trong chat | Cache ứng dụng theo tài khoản và hội thoại | Cache có thể bị xóa khi đổi trạng thái tài khoản. |
| Trạng thái đã đọc tin | localStorage của trình duyệt | Không đồng bộ trạng thái đọc qua thiết bị bằng cơ chế này. |

Lỗi ghi nháp do quota hoặc bộ nhớ bị chặn được bỏ qua. Người dùng vẫn nhập bình thường mà không có dấu hiệu nháp không được giữ. [Lưu nháp](../apps/web/src/lib/tab-draft.ts#L14) · [Nháp đơn](../apps/web/src/features/booking/BookingForm.tsx#L79) · [Nháp ảnh](../apps/web/src/features/booking/GalleryPanel.tsx#L41) · [Xóa cache](../apps/web/src/lib/auth.tsx#L51)

**A07 · Vừa · Mã · Thông tin lưu đăng nhập nằm xa lúc quyết định đăng nhập.** Trang Riêng tư có giải thích bộ nhớ trình duyệt, ngôn ngữ và tin đã đọc. Tại form chưa thấy giải thích tương ứng về thời gian làm việc hoặc phạm vi giữ bản nháp. Trong mã web đã đọc, ứng dụng dùng Supabase Auth và gửi Bearer token. Chưa có bằng chứng quy lỗi cho cookie hết hạn, cũng chưa có căn cứ để kết luận thiếu một loại banner bắt buộc. [Nội dung Riêng tư](../apps/web/src/locales/site.ts#L112) · [Khởi tạo và gửi phiên](../apps/web/src/lib/api.ts#L13)

<a id="dau"></a>

## 07 · Bản lưu từ web, dấu tên và chống đăng lại

**Ranh giới kiểm tra** · “Tên đăng nhập” được hiểu là tài khoản tác giả. Nếu ý định là ghi người đang tải xuống, đường ảnh công khai không xác định người nhận theo cách đó. Phân tích dưới đây xét dữ liệu trình duyệt được ứng dụng cấp, không đánh giá cấu hình public storage.

### W01 · Cao theo yêu cầu · Mã · WebP và dấu tên chưa có cùng phạm vi

| Đường nhận ảnh | Ứng dụng đang cấp gì | Khoảng cách với yêu cầu |
|---|---|---|
| Khách xem ảnh portfolio qua `/v1/portfolio-media` | Ảnh đã ghép chữ vào pixel, WebP, cạnh tối đa 1.280 hoặc 320 cho thumb | Đúng định dạng ở đường này. Nội dung chữ phụ thuộc chủ album và dữ liệu tên có sẵn. |
| Chủ sở hữu mở trình sửa | URL ký cho tệp lưu trữ, không đi qua lớp ghép dấu công khai | Có đường nhận bản chưa ghép dấu cho người có quyền sửa. |
| Phản hồi gắn ảnh mới | Hàm tạo URL nhận địa chỉ Supabase, không truyền API origin ở nhánh này | Trường URL trong phản hồi không nhất quán với URL bản công khai. Khả năng mở trực tiếp chưa kiểm tra. |
| Khách duyệt preview buổi chụp | WebP có chữ FrameRoom ở giữa | Thiếu tên tài khoản, vị trí và cách hiển thị khác với portfolio. |
| Bàn giao | Có cả luồng giao nguyên tệp JPG, PNG, ZIP, RAW và WebP | Yêu cầu áp dụng cho toàn trang sẽ xung đột với tác vụ giao tệp gốc. |

[Đường ảnh công khai](../apps/api/src/routes/catalog.ts#L74) · [Editor của chủ](../apps/api/src/services/catalog.ts#L487) · [URL sau gắn ảnh](../apps/api/src/services/catalog.ts#L599) · [Preview](../apps/api/src/services/media.ts#L302) · [Bàn giao](../apps/api/src/services/media.ts#L90)

**W02 · Cao theo yêu cầu · Mã · Dấu tên không luôn là username và không phân biệt người tải.** Truy vấn ưu tiên username của photographer, sau đó tên studio, tên hiển thị hoặc chỉ thương hiệu. Người trong cùng studio không có dấu riêng trên từng ảnh. Tài khoản có thể đổi username, nên hai lần nhận cùng tác phẩm ở hai thời điểm có thể có chữ khác nhau. Một ảnh cũ đã lưu với tên trước đây không phản ánh lần đổi sau. [Tên trong SQL](../apps/api/src/routes/catalog.ts#L92) · [Tên ở cloud](../apps/api/src/services/cloud-catalog.ts#L697) · [Đổi username](../apps/web/src/features/catalog/ProviderForms.tsx#L539)

**W03 · Vừa · Mã · Dấu hiện cả khi xem lưới và biến thiên theo chiều rộng ảnh.** Chữ đặt gần góc phải dưới ở 97% ngang, 94% dọc, độ đục 0,62. Cỡ chữ tính theo chiều ảnh và độ dài tên. Ví dụ ảnh dọc rộng 200 px, tên 20 ký tự cho cỡ tối đa khoảng 8,4 px trước khi thu tiếp trong thẻ. Dấu có thể khó đọc trên nền nhiều chi tiết, trong khi ảnh khác lại trùng chi tiết chính. Chưa đo độ đọc trên ảnh thật sau xử lý máy chủ. [Công thức dấu](../apps/api/src/services/media.ts#L113)

**W04 · Cao theo yêu cầu · Mã · Định dạng server trả và định dạng người dùng lưu là hai phạm vi kiểm soát khác nhau.** Ở endpoint công khai, cả phản hồi ảnh lớn và thumb đều ghi `image/webp` và tên `frameroom-photo.webp`. Inspect của chính phản hồi này thấy dữ liệu đã ghép dấu. Điều đó không bảo đảm mọi phản hồi ở mọi quyền truy cập đều như vậy, cũng không giới hạn định dạng của bản chụp màn hình hay bản người xem tự chuyển đổi sau khi nhận pixel. Tên tải mặc định còn giống nhau cho mọi tác phẩm. Chưa kiểm tra Network của bản triển khai thật. [Header phản hồi](../apps/api/src/routes/catalog.ts#L115)

### W05 · Cao · Mã · “Trùng với tác phẩm đã đăng” có thể là một bản nháp của chính người đang thao tác

Phép so khác chủ dùng cặp `photographer_id, studio_id`. Một photographer vừa có portfolio cá nhân vừa quản lý studio là hai chủ theo phép so. Ảnh ở album không bị xóa và bản ghi ảnh không bị ẩn được đưa vào kiểm tra, kể cả album nháp hoặc trạng thái album khác published. Mặt khác, ảnh cùng chủ trong hai album hay cùng lô không bị chặn bởi điều kiện khác chủ này. Câu lỗi khẳng định một tác giả khác đã đăng vượt quá điều mà phép so xác nhận. [So chủ](../apps/api/src/repositories/catalog.ts#L1190) · [Thông báo](../apps/web/src/locales/vi.ts#L653)

**W06 · Cao · Mã · Kết quả khớp tệp và gần giống hình ảnh đều trả một lỗi.** Hệ thống kiểm SHA-256 rồi có nhánh so số bit khác tối đa 3/64, chênh tỷ lệ theo log dưới 0,015, lệch màu trung bình tối đa 3/255 với điều kiện đủ biến thiên ở ảnh mới. Cắt, lật hay đổi màu đáng kể có thể lọt. Hai khung chụp liên tiếp có thể đủ gần để bị từ chối. Người đăng không thấy loại khớp, ảnh đối chiếu hay đường giải thích quyền dùng chung từ màn lỗi. [So khớp](../apps/api/src/repositories/catalog.ts#L1197) · [Cùng lỗi 409](../apps/api/src/services/catalog.ts#L590)

**W07 · Vừa · Mã · Cách so gần giống có thể phụ thuộc chiều đối chiếu.** Điều kiện đủ biến thiên được kiểm tra trên màu của ảnh đang đăng. Báo cáo quét kho mô tả chỉ cần ít nhất một trong hai ảnh đủ biến thiên. Với cặp ở sát ngưỡng, số cặp trong báo cáo chưa dự đoán chính xác bao nhiêu lượt đăng sẽ bị chặn. Nhóm ảnh gallery còn dùng ngưỡng khác, 11 bit và 26 mức màu. “Cùng nhóm”, “gần giống” và “vi phạm” là ba kết luận khác nhau. [So khi đăng](../apps/api/src/repositories/catalog.ts#L1206) · [So khi nhóm](../apps/api/src/services/gallery-groups.ts#L27)

**W08 · Cao · DB + báo cáo đối soát · Kho cũ còn ảnh gần nhau thuộc các hồ sơ khác nhau.** DB hiện có đủ ba dấu ở 1.197 ảnh chưa ẩn trong album chưa xóa, gồm cả nháp. [Đợt đối soát đã có](doi-soat-anh-2026-12-13.md) ghi 14 cặp gần nhau, 12 cặp khác hồ sơ, 2 cùng hồ sơ, không phát hiện cặp trùng SHA-256 tệp lưu. Đây là kết quả đợt quét trước, không phải 14 vi phạm đã xác minh. Màn từ chối upload mới không xử lý các cặp đã có từ trước.

<a id="toc-do"></a>

## 08 · Phản hồi sau thao tác, số lượt tải và độ trễ

### H01 · Cao · DB · Tìm bằng chữ đã có khoảng chờ đáng kể trước cả lúc tải ảnh

Một lượt đo cho mỗi câu từ máy kiểm tra đến DB đang cấu hình, dùng cùng phiên kết nối. Thời gian gồm mạng, thực thi SQL và phần tổng hợp nhỏ để kiểm tra 12 ID. Đây không phải thời gian riêng của PostgreSQL hay tốc độ trang production.

| Câu | Thời gian khứ hồi |
|---|---:|
| ao dai | 682 ms |
| áo dài | 701 ms |
| chân dung | 816 ms |
| áo dài trắng Đà Lạt | 967 ms |
| ảnh cưới ban đêm | 1.225 ms |
| chụp ảnh xyzkhongtontai | 1.228 ms |

Trong cùng loạt đo, các truy vấn đếm đơn giản mất khoảng 236–292 ms. Nhánh chữ dựng tập ảnh đủ điều kiện, chuẩn hóa từ vựng, ghép nhãn, tạo văn bản cho ảnh và xếp hạng trước khi lấy trang. Lần tìm có vector còn có bước chờ mã hóa, timeout 3,5 giây nếu cấu hình encoder. Không cộng thời hạn này vào số đo như độ trễ thường trực. [SQL](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L35) · [Encoder](../apps/api/src/services/photo-search.ts#L14) · [Điểm gọi](../apps/api/src/routes/catalog.ts#L507)

**H02 · Vừa · Mã · Trang 2 có thể tốn lại phần lớn công việc trang 1.** Mỗi lượt 12 ảnh gửi page, pageSize và điều kiện. Bộ nhớ mã hóa giữ vector theo từ khóa, còn nhánh SQL vẫn tính lại thứ hạng rồi mới OFFSET. Nếu trang cuối vừa đủ 12 ảnh, frontend vẫn coi có thể còn trang kế và có thể gọi thêm một lượt rỗng khi cuộn tới cuối. Danh sách thay đổi giữa hai lần đọc còn làm vị trí theo offset dịch chuyển. [Phân trang](../apps/web/src/pages/DiscoverySearchPage.tsx#L76) · [Tự tải](../apps/web/src/features/catalog/SearchPagination.tsx#L20) · [Xếp hạng](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L116)

**H03 · Vừa · UI + Mã · Chưa mở chat đã đọc ba danh sách hội thoại.** Trong tab mới của thợ, mở Tạo bộ ảnh có 5 đường API khác nhau gồm hồ sơ, tóm tắt thông báo, hội thoại trực tiếp, hội thoại dự án và nhóm. Mở Tác phẩm thêm danh sách album, tổng 6. Dự án và Lịch chụp mỗi màn 7 trong mẫu. Ba danh sách chat có khoảng làm mới 15 giây khi đang hoạt động, tương đương tối đa danh nghĩa 12 lượt/phút theo riêng nhịp này nếu chạy đều. Số thực phụ thuộc trạng thái tab và cache. [Khởi tạo](../apps/web/src/features/messaging/ChatLauncher.tsx#L17) · [Khoảng làm mới](../apps/web/src/features/messaging/inbox-data.ts#L30)

**H04 · Vừa · Mã · Một lần gõ tìm người có thể tạo nhiều lượt đọc trước khi tìm chính thức.** Sau 200 ms và đủ điều kiện gợi ý, bộ tìm chung gọi song song hai danh sách, tối đa 5 người và 5 studio. Một bên lỗi làm cả Promise.all thất bại. Gợi ý chỉ mang từ khóa và giới hạn, không có thành phố, giá hay đánh giá đang lọc. Mở gợi ý có thể đến người không xuất hiện trong danh sách khi bấm tìm. [Hẹn truy vấn](../apps/web/src/components/AccountLookup.tsx#L68) · [Hai danh sách](../apps/web/src/features/catalog/ProviderLookup.tsx#L26)

**H05 · Cao · DB + Mã · Ảnh thu nhỏ trên lưới vẫn có thể đòi tải tệp chính ở máy chủ.** Lưới đã ưu tiên thumbnail. Tuy nhiên 1.190/1.196 ảnh công khai mang đường dẫn .jpg. Endpoint chỉ đổi sang đường dẫn `_thumb.webp` khi tên gốc kết thúc bằng .webp. Với nhóm cũ, máy chủ tra chủ, lấy tệp chính rồi thu nhỏ, ghép chữ và mã hóa WebP. Cache phản hồi riêng 60 giây. Khách nhận ảnh nhỏ nhưng chi phí phía máy chủ vẫn lặp sau khi cache hết hạn. [Chọn nguồn](../apps/web/src/features/catalog/PhotoDiscoveryGrid.tsx#L20) · [Đọc và tạo ảnh](../apps/api/src/routes/catalog.ts#L89)

**H06 · Vừa · UI + DB + Mã · Mở một ảnh kéo theo dữ liệu cả album.** Ở màn chi tiết mẫu, request là `/v1/portfolios/album-review`. Trang tìm ảnh cần xem trong mảng rồi dựng lưới toàn bộ ảnh còn lại. Album công khai lớn nhất trong lần đo có 55 ảnh. Như vậy mở một tấm có thể nhận thông tin của cả 55 và dựng thêm 54 ô. Có lazy loading, chưa thể coi đây là 55 lần tải tệp ngay lúc mở. [Trang ảnh](../apps/web/src/pages/PhotoDetailPage.tsx#L14) · [Lấy danh sách và nhãn](../apps/api/src/services/catalog.ts#L482)

**H07 · Vừa · Mã · Gallery của chủ có chi phí khác gallery của khách.** Trình sửa lấy URL ký riêng cho từng ảnh bằng Promise.all, không trả thumbnailUrl ở nhánh owner. Lưới dùng URL ảnh chính. URL ký có hạn 300 giây. Một ảnh ở cuối trang lâu chưa cuộn tới có thể được yêu cầu sau thời hạn nếu chưa được cấp lại. Lỗi ảnh ở lưới có fallback, ảnh chính trang chi tiết chỉ kiểm URL có tồn tại trước khi render. [Chi tiết chủ](../apps/api/src/services/catalog.ts#L487) · [Thời hạn](../apps/api/src/services/media.ts#L163) · [Ảnh chính](../apps/web/src/pages/PhotoDetailPage.tsx#L31)

**H08 · Cao · Mã · Một lô 12 ảnh gồm nhiều lượt xử lý phía sau một nút.** Trường hợp tạo mới thành công có một POST tạo album, 12 lượt gửi tệp và 12 lượt gắn ảnh, tổng 25 lượt ghi từ frontend trước các lượt làm mới. API tạo ảnh chính và thumb, rồi bước gắn tải lại cả hai để kiểm định. Phần so trùng dùng cùng một khóa giao dịch cho các lần đăng ký ảnh, kể cả khác chủ. Ba tác vụ tải đồng thời ở frontend vẫn có đoạn phải xếp hàng ở DB. Đây là đếm theo luồng, chưa phải kiểm thử tải đồng thời. [Upload](../apps/web/src/features/catalog/PortfolioUpload.tsx#L93) · [Kiểm lại tệp](../apps/api/src/lib/portfolio-upload.ts#L59) · [Khóa](../apps/api/src/repositories/catalog.ts#L1195)

**H09 · Vừa · Mã · Cập nhật trước phản hồi có phạm vi không đồng đều.** Đổi tên, trạng thái, sửa hoặc bỏ ảnh có nhánh cập nhật cache. Upload và gắn ảnh portfolio được loại riêng, kết quả chờ lô xong rồi làm mới ba đường album. Dữ liệu tìm ảnh dùng khóa khác và có thời gian coi là còn mới 60 giây. Sau khi thêm ảnh vào album đang công khai, quay lại cùng kết quả tìm kiếm có thể vẫn thấy danh sách trước đó. [Loại trừ](../apps/web/src/lib/optimistic-updates.ts#L17) · [Làm mới lô](../apps/web/src/features/catalog/photo-batch.ts#L24) · [Cache tìm](../apps/web/src/pages/DiscoverySearchPage.tsx#L17)

**H10 · Vừa · Mã · Thay đổi nhỏ cũng có thể làm nhiều vùng truy vấn lại.** Kết thúc nhóm thao tác cập nhật trước phản hồi, cache đánh dấu cũ toàn bộ truy vấn thuộc api, profile, conversation và people-search. Cả thao tác có hàm cập nhật trả nguyên dữ liệu cũng có thể đi qua nhánh này. Truy vấn đang hoạt động có thể đọc lại ngay, truy vấn không hoạt động có thể đọc lại lúc quay về. Đây là tải lại dữ liệu trong ứng dụng. Chưa có bằng chứng các thay đổi này gây tải lại toàn bộ tài liệu HTML. [Điều kiện](../apps/web/src/lib/optimistic-updates.ts#L33) · [Kết thúc thao tác](../apps/web/src/lib/optimistic-cache.ts#L83)

**H11 · Vừa · Mã · Đọc hết thông báo vẫn chờ ghi rồi đọc lại.** Nút dùng request trực tiếp, sau PATCH còn chờ làm mới summary và trang hiện hành. Các nút lọc và chuyển trang bị khóa trong lúc chờ. Dấu chưa đọc không phản ánh ngay thao tác vừa bấm. [Ghi trạng thái](../apps/web/src/lib/notifications.ts#L23) · [Khóa giao diện](../apps/web/src/pages/NotificationsPage.tsx#L40)

**H12 · Cao · Mã · Trong lúc gom ảnh, dữ liệu cả workspace được đọc lặp.** Màn Brief đã có nhánh gọn. Ở Gallery, Giao ảnh hoặc tab Ảnh của dự án, lúc gom nhóm đang chờ hoặc đang chạy, chu kỳ truy vấn là 4 giây, bình thường 30 giây. API cấp URL cho mảng ảnh và từng tệp giao. Giới hạn 48 thẻ trên màn không giảm số bản ghi của workspace. Lưới thử đọc thumbnailUrl nhưng route này gắn url ảnh preview. [Chu kỳ](../apps/web/src/pages/BookingsPage.tsx#L115) · [Cấp URL](../apps/api/src/routes/business.ts#L480) · [Dữ liệu workspace](../apps/api/src/services/bookings.ts#L1023)

**H13 · Vừa · Mã · Thêm một ảnh có thể khiến cả vòng phải được đọc lại để chia nhóm.** Mỗi job lấy tất cả ảnh theo gallery và vòng, tải theo nhóm 6, sau đó gom lại. Một vòng 120 tấm có thể cần 20 đợt đọc nếu job hoàn tất. Khi revision thay đổi giữa chừng, phần đã xử lý của job cũ có thể bị bỏ. Thời gian đợi sẽ phụ thuộc tổng số ảnh của vòng và nhịp bổ sung, không chỉ số ảnh mới. [Worker](../apps/api/src/services/gallery-groups.ts#L75)

<a id="db"></a>

## 09 · Dấu vết crawler, dữ liệu ảnh và vòng đời tệp

### D01 · Cao về tính nhất quán · DB · 167 tệp chưa khớp được với ảnh hoặc thumb theo quy ước

Đối chiếu `storage.objects` của portfolio-images với **toàn bộ** đường dẫn trong portfolio_images, kể cả bản ghi ẩn và album xóa mềm. Tính thêm đường dẫn thumbnail bằng cách thay đuôi .webp của tệp chính bằng `_thumb.webp`. Không suy diễn định dạng từ tên file.

| Quan sát tại thời điểm rà | Kết quả |
|---|---:|
| Tổng object portfolio | 1.390 |
| Object khai báo MIME image/webp | 1.390 |
| Chưa khớp với đường dẫn ảnh hoặc thumb theo công thức trên | 167 |
| Trong 167 tệp, đã tồn tại hơn 7 ngày | 167 |
| Tên .jpg / tên .webp trong nhóm chưa khớp | 153 / 14 |
| Trong 14 tên .webp, số tên kết thúc kiểu _thumb.webp | 7 |
| Tổng dung lượng khai báo của 167 tệp | 16.649.300 byte, khoảng 15,9 MiB |
| Tệp chính không tìm thấy ở 1.196 ảnh công khai | 0 |
| Hàng trong private.pending_portfolio_uploads | 0 |
| Object trong search-uploads | 0 |

Chưa xác định 167 object là tệp vô chủ. Phép nối không bao quát quy ước thumbnail lịch sử, tham chiếu bên ngoài bảng ảnh hay bản giữ lại có chủ đích. Job dọn upload dang dở chỉ xét hàng được stage quá 7 ngày, mỗi lần tối đa 50. Tại thời điểm đo, hàng đợi rỗng nên 167 tệp này nằm ngoài diện được job nhận diện. [Điều kiện job](../apps/api/src/services/maintenance.ts#L20) · [Đánh dấu tệp mới](../apps/api/src/routes/uploads.ts#L71)

**D02 · Vừa · DB + Mã · “Đã xóa” trên giao diện không mô tả tình trạng tệp.** Có 45 album, 4 xóa mềm, 2 nháp chưa xóa, 1 trong hai nháp không có ảnh hiển thị. Trong 1.215 hàng ảnh, 17 hàng ẩn vẫn khớp tệp chính, 1 hàng thuộc album xóa mềm cũng khớp tệp chính. Các nhóm này được tính riêng với 167 đường dẫn chưa khớp. API xóa ảnh đặt is_hidden, xóa album ghi deleted_at. Chưa có căn cứ xem việc lưu lại là lỗi mất dữ liệu hay tệp phải xóa. [Xóa ảnh](../apps/api/src/services/catalog.ts#L605) · [Xóa album](../apps/api/src/repositories/catalog.ts#L1177)

**D03 · Vừa · DB · Tên đuôi tệp và MIME kể hai câu chuyện khác nhau.** Trong 1.196 ảnh công khai, 1.190 có tên .jpg và metadata image/webp, 6 có tên .webp. Cả 6 có thumb theo quy ước hiện hành. Phép thay phần mở rộng cũ bằng `_thumb.webp` trên nhóm không mang đuôi WebP không tìm thấy tệp tương ứng. Tổng dung lượng khai báo của tệp chính công khai là 108.099.022 byte. Số liệu này không đo tổng byte tải khi duyệt. Không có bằng chứng 1.190 tệp đó đang trả dữ liệu JPEG chỉ vì tên. [Quy tắc chọn biến thể](../apps/api/src/routes/catalog.ts#L103)

**D04 · Cao · DB + Mã · Hai loại mã băm có ý nghĩa khác nhau trên cùng một hàng.** 1.207/1.215 hàng có content_sha256. Trong 1.197 ảnh chưa ẩn thuộc album chưa xóa, 1.190 có giá trị content_sha256 và stored_sha256 khác nhau. Một giá trị có thể mô tả nguồn trước chuyển đổi, giá trị kia mô tả tệp đang lưu. Nhánh vector ưu tiên content_sha256 khi có, nhánh chống trùng so với cả hai. Đếm tệp trùng, kiểm độ mới vector và kiểm ảnh sau chuyển định dạng vì vậy có thể cho những kết quả khác nhau. [Nguồn hash](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L12) · [Chọn hash khi tìm](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L37) · [Quét trùng](../apps/api/src/repositories/catalog.ts#L1197)

**D05 · Vừa · DB + Mã · Dữ liệu nhập cũ vẫn trộn với nội dung cộng đồng.** Có 36 hàng photographer, 38 album và 1.207 hàng ảnh mang dataset_key. 1.190 ảnh công khai có import_metadata khác rỗng, toàn bộ 1.190 ảnh công khai mang khóa dataset đều có provenance là captured. Trường này mô tả loại ảnh, không xác nhận quyền tác giả của tài khoản đang hiển thị. Với người xem, ảnh nhập có thể mang dấu tên hồ sơ y như ảnh vừa do chủ hồ sơ cung cấp. [Mô hình ảnh](../supabase/schema.sql#L165) · [Nguồn tên trên ảnh](../apps/api/src/routes/catalog.ts#L93)

**D06 · Vừa · DB + Mã · Chưa tách được phần crawler không còn dùng khỏi phần vẫn ảnh hưởng search.** Có 17 bộ dataset_studio_sets, 1.105 liên kết dataset_studio_set_images và 306 dấu trong dataset_image_rejections. Không thấy hai bảng bộ dữ liệu đầu được dùng trực tiếp trong luồng web/API đã dò. Bảng loại trừ, dataset_key và pixel_sha256 trong import_metadata vẫn được SQL tìm ảnh đọc. Không có ảnh công khai hiện khớp các dấu loại trừ theo bốn điều kiện kiểm tra. Việc hiện không có kết quả trùng không chứng minh bảng đã vô dụng. [Ba bảng](../supabase/schema.sql#L536) · [Điều kiện tìm](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L50)

**D07 · Vừa · Mã · Trạng thái cấu trúc nằm rải ở DB, schema, migration và kiểu sinh tự động.** Snapshot có dataset_sort_order ở photographer, dataset_key ở album, các trường suggested_genre, label_status, collected_at của ảnh và hai bảng dataset_studio. Migration ngày 13/12 bổ sung một số cột nhập vào portfolio_images và tags nhưng không mô tả lại toàn bộ cấu trúc đó. Kiểu portfolio_images đang lưu trong repo có content_sha256 nhưng thiếu stored_sha256, visual_edges, visual_colors. Người đọc schema và người đọc file type đang thấy hai phiên bản khác nhau. Chưa dựng lại DB trắng để xác nhận lỗi thực thi. [Snapshot](../supabase/schema.sql#L177) · [Migration](../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql#L10) · [Kiểu TypeScript](../packages/shared/src/db.types.ts#L682)

**D08 · Vừa · DB · Dữ liệu mô tả tác phẩm không đều.** 98 ảnh công khai không có nhãn đang hoạt động, 95 ảnh không có chú thích, 93 ảnh vừa thiếu chú thích vừa không có dòng gắn nhãn nào. Có 1.083 giá trị chú thích khác nhau sau khi bỏ trống. Những ảnh ít dữ liệu phụ thuộc nhiều hơn vào tên và mô tả chung của album, tên chủ, genre hoặc vector. Nhiều ảnh cùng bộ có thể khó phân biệt bằng tìm chữ. Các nhóm số liệu giao nhau, không cộng thành số ảnh lỗi.

<a id="mau"></a>

## 10 · Màu sắc, độ dễ đọc và cấu trúc dùng chung

**C01 · Cao · Mã · Ghim số trong giao diện tối có nguy cơ gần như biến mất.** CSS dùng chữ trắng trên nền `var(--fr-ink)`. Ở chế độ sáng nền là #354568. Sang chế độ tối biến này đổi thành #e6eaf5, trong khi chữ vẫn trắng. Theo hai mã màu khai báo, tỷ lệ tương phản chỉ khoảng 1,2:1. Trong tác vụ thợ cần biết số nào tương ứng với nhận xét nào, dấu ghim là thông tin chính. Đây là tính từ CSS, chưa đo trực tiếp pixel của ghim tối. [Ghim](../apps/web/src/features/booking/proofing-groups.css#L274) · [Biến tối](../apps/web/src/theme.css#L34)

**C02 · Vừa · UI + Mã · Màu “đã chọn” bị quy tắc chung thay thế.** Nút chọn ở hộp so sánh khai báo nền xanh nhạt #e2ebd8 khi aria-pressed=true. Đo thực tế chế độ tối nhận chữ #f2f5ff, nền #2b354f, đúng màu nút liên kết thông thường của theme tối. Người dùng còn chữ “Bỏ chọn” để nhận biết, nhưng tín hiệu màu của trạng thái không còn như khai báo riêng. [Ảnh thực nghiệm](kiem-tra-luong-2026-12-13/so-sanh-toi.png) · [Màu riêng](../apps/web/src/features/booking/proofing-groups.css#L310) · [Màu chung](../apps/web/src/theme.css#L145)

**C03 · Vừa · UI · Cùng cấp điều hướng nhưng trọng lượng thị giác khác xa nhau.** Ở 375 px, tiêu đề Dự án của bạn cao 28 px, nút tạo hình chữ nhật bo góc nằm cùng hàng, thông báo rỗng đã thấy trong màn đầu. Tác phẩm dùng tiêu đề cao 116 px, họa tiết hoa, nút dạng viên, tới cuối màn vẫn chưa thấy bản nháp. Lịch chụp cũng có khối giới thiệu lớn trước lịch. Ba màn làm việc liên tiếp không có vị trí ổn định cho tiêu đề và tác vụ chính. [Dự án](kiem-tra-luong-2026-12-13/du-an-375.png) · [Tác phẩm](kiem-tra-luong-2026-12-13/portfolio-375.png) · [Lịch](kiem-tra-luong-2026-12-13/lich-375.png)

**C04 · Vừa · Mã · Header dùng chung bị thay đổi bởi CSS thuộc nhiều màn.** Cùng masthead và topbar-actions xuất hiện trong editorial.css, design.css và profiles.css. Quy tắc trong profiles.css dựa vào :has của toàn app để ẩn ô tìm khi có dashboard hoặc editor. Thêm một lớp vào phần thân trang có thể đổi bố cục thanh đầu ở cách xa nó. Lỗi tablet M01 nằm ngay ngoài điều kiện tối đa 760 px. [Editorial](../apps/web/src/editorial.css#L116) · [Design](../apps/web/src/design.css#L1293) · [Profiles](../apps/web/src/profiles.css#L1025)

**C05 · Vừa · Mã · Một lớp hiển thị gánh nhiều loại hành động.** `.button-link` được dùng cho liên kết chuyển trang, nút chọn ảnh có trạng thái và nút quay lại. Cạnh đó là Action của thư viện giao diện, text-button, nút tùy biến và label giả nút mở tệp. Sửa màu liên kết có thể tác động nút chọn ảnh, còn quy tắc cho button không tác động label chọn tệp. Đây là nguyên nhân cụ thể khiến thay màu dùng chung dễ bỏ sót. [CSS nền](../apps/web/src/editorial.css#L80) · [Chọn tệp](../apps/web/src/components/ui.tsx#L385) · [Nút chọn](../apps/web/src/features/booking/PhotoComparison.tsx#L76)

**C06 · Vừa · Mã · Một tác vụ có hai nơi quản lý state và quy tắc khác nhau.** Tạo album thường dùng usePortfolioSelection. Tạo trong gói có kiểu AlbumPhotoDraft, bản đồ transfers, xử lý xóa, kiểm tra hợp lệ và cách báo lỗi riêng. Hai nơi dùng chung bộ chạy lô nhưng không dùng chung nghĩa của hoàn thành, nguồn ảnh hay lỗi từng tệp. Ví dụ tên dài quá 120 ký tự được kiểm tra ở AlbumFields, còn biến valid tại màn gói mới xét tên có chữ, số ảnh và độ dài caption trước khi schema parse lúc lưu. [Tạo thường](../apps/web/src/features/catalog/PortfolioUpload.tsx#L20) · [Tạo trong gói](../apps/web/src/features/catalog/ProviderForms.tsx#L351) · [Giới hạn tên](../apps/web/src/features/catalog/AlbumFields.tsx#L22)

**C07 · Vừa · Mã · Thay đổi một trạng thái nghiệp vụ phải đọc xuyên nhiều trách nhiệm.** GalleryPanel.tsx có 670 dòng, cùng xử lý Drive, hạn mức, ghim, phân trang, vòng chỉnh và gửi dữ liệu. BookingsPage.tsx có 712 dòng, gồm danh sách, workspace, tab và bàn giao. StudioPage.tsx có 714 dòng, cùng điều phối dashboard, nhóm, tài nguyên và dịch vụ. Vấn đề cụ thể là điều kiện đúng ở một vùng có thể khóa vùng khác mà không giải thích, như G01. Số dòng chỉ cho biết phạm vi phải đọc. [Gallery](../apps/web/src/features/booking/GalleryPanel.tsx#L54) · [Lịch](../apps/web/src/pages/BookingsPage.tsx#L101) · [Studio](../apps/web/src/pages/StudioPage.tsx#L331)

**C08 · Vừa · Mã · Nội dung tiếng Việt và hành vi mặc định phân tán.** Ngôn ngữ khởi tạo là en, theme khởi tạo light khi không có lựa chọn đã lưu. Người dùng máy tiếng Việt hoặc đang dùng nền tối chưa chắc gặp cùng màn như ảnh minh họa trong báo cáo. Trong một form, tên trường, hướng dẫn và lỗi được lấy từ nhiều nhóm như portfolio, workspaceUi, site, design và errors. Ví dụ lỗi ảnh bảo chọn ảnh khác nhưng nhãn hành động của lô yêu cầu thử lại. [Ngôn ngữ](../apps/web/src/lib/locale-store.ts#L5) · [Theme](../apps/web/src/lib/theme-store.ts#L15) · [Lời nhắc](../apps/web/src/locales/site.ts#L106) · [Lỗi](../apps/web/src/locales/vi.ts#L653)

<a id="do"></a>

## Phạm vi và số đo để đối chiếu

Mười màn × bốn khung nhìn trên Chromium headless của dự án. Giao diện tiếng Việt, thu phóng mặc định, giảm chuyển động, API và phiên giả lập, ảnh mẫu trong repo, chặn tài nguyên ngoài. Các số là tọa độ y của mép trên tính từ đầu trang theo CSS pixel, làm tròn. Số lớn hơn chiều cao khung nhìn nghĩa là phải cuộn mới gặp. Hàng “Tên kết quả” dùng thẻ thiếu ảnh bìa. Số 1.046 ở form đăng ký và ở thông báo đăng nhập lại đến từ hai phép đo riêng.

| Thành phần | 320 × 640 | 375 × 812 | 768 × 1.024 | 1.440 × 900 |
|---|---:|---:|---:|---:|
| Trang chủ, nút khám phá | 971 | 780 | 628 | 663 |
| Khám phá, thẻ đầu | 568 | 522 | 224 | 223 |
| Khám phá, tên kết quả đầu | 806 | 801 | 438 | 505 |
| Thể loại, ảnh đầu | 1.114 | 1.069 | 797 | 813 |
| Album công khai, ảnh đầu | 1.020 | 859 | 664 | 621 |
| Chi tiết, ảnh chính | 518 | 473 | 278 | 277 |
| Đăng ký, nút tạo tài khoản | 1.744 | 1.597 | 1.002 | 973 |
| Tác phẩm, tiêu đề | 522 | 522 | 346 | 296 |
| Tạo bộ, vùng thêm ảnh | 559 | 517 | 699 | 705 |
| Tạo bộ, nút tạo khi chưa chọn tệp | 689 | 625 | 796 | 803 |
| Dự án, tiêu đề | 444 | 443 | 224 | 219 |
| Lịch chụp, tiêu đề | 522 | 522 | 322 | 296 |

Kiểm tra bổ sung ở 640, 720, 820, 900, 1.024 và 1.280 px trên Khám phá. Kịch bản tương tác riêng dùng một lô 12 ảnh mẫu, lô hai tệp giả lập lỗi một phần, 20 ảnh duyệt có nhóm ba ảnh, nền tối và URL hết phiên. Chưa đo cảm ứng trên thiết bị thật, bàn phím ảo, Safari, thời gian phản hồi toàn tuyến production, tỷ lệ logout hoặc chất lượng tìm bằng vector thật.

Số DB lấy qua các giao dịch chỉ đọc và rollback ngày 13/12/2026. “Công khai” trong thống kê ảnh xét album published chưa xóa, ảnh chưa ẩn, người chụp hoặc studio đang hiển thị. “Chưa ẩn trong album chưa xóa” còn bao gồm nháp. Vì vậy số 1.196 và 1.197 có phạm vi khác nhau. Các ảnh chụp là dữ liệu mẫu, không minh họa trực tiếp kết quả DB.

Bản này đối chiếu lại [feedback lần trước](feedback-luong-web-2026-12-13.md) trên mã đang chỉnh. Không tính lại các nhận định cũ như nháp rỗng biến mất, bắt buộc qua 19 lần “Ảnh tiếp”, luôn mở nhầm cặp đầu, mất toàn bộ lựa chọn sau tải lại cùng tab hoặc hoàn toàn chưa có watermark và quét trùng. Không có thay đổi vào mã ứng dụng, dữ liệu hay tệp ảnh gốc trong đợt rà này.
