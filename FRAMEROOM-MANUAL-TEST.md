# FrameRoom · Checklist kiểm thử thủ công

**Mục tiêu** — Đi hết một vòng từ tìm dịch vụ, đặt lịch và làm việc với ê-kíp đến bàn giao, đánh giá, lưu trữ và quản trị. File này có 310 mục thuộc 23 nhóm, gồm cả 24 hạng mục trong `prompt.md` và các màn hình vừa thiết kế lại. Mọi ô đều để trống cho lượt kiểm thử của bạn.

| Thông tin lượt chạy                   | Điền khi bắt đầu                |
| ------------------------------------- | ------------------------------- |
| Ngày, người kiểm thử                  |                                 |
| URL môi trường, phiên bản hoặc commit |                                 |
| Máy tính, trình duyệt                 |                                 |
| Điện thoại, trình duyệt               |                                 |
| Múi giờ, ngôn ngữ, chủ đề             | UTC+7 · Việt / Anh · Sáng / Tối |
| Bước đang dừng, mã lỗi cần thử lại    |                                 |

## Cách chạy một lượt

1. Dùng **môi trường thử và tài khoản thử**. Chỉ gửi thư, mời người, xóa dữ liệu, ẩn nội dung và thay quyền trên mẫu đã chuẩn bị. Không ghi mật khẩu, mã xác thực hoặc đường dẫn ký riêng vào file này.
2. Mở hai hồ sơ trình duyệt độc lập cho khách và bên cung cấp. Dùng cửa sổ riêng cho quản trị. Thay `:id`, `:studioId`, `:photoId` trong đường dẫn bằng mã thật của bản ghi thử.
3. Mỗi dòng có dạng **mã · thao tác → kết quả cần thấy**. Đổi `[ ]` thành `[x]` khi đạt. Nếu có lỗi, giữ ô trống, ghi **LỖI + mã lỗi** cuối dòng. Dùng **CHẶN + lý do** khi thiếu điều kiện, **KAD + lý do** nếu không áp dụng. Không tính CHẶN là đạt.
4. Các mã trong ngoặc vuông chỉ điều kiện riêng. **[M]** cần hộp thư thử, **[L]** cần mô phỏng lỗi hoặc mạng chậm, **[T]** cần mốc thời gian hoặc dữ liệu dựng sẵn, **[D]** cần Google Drive, **[F]** cần dịch vụ trợ lý hoặc xử lý ảnh. Chỉ đổi mạng trên máy thử và bật lại sau mỗi ca.
5. Kiểm tra cả hai phía sau mỗi lần gửi, duyệt, hủy, giao hoặc đổi quyền. Ghi mã đối tượng, tải lại trang và so sánh. Nếu mất kết nối sau khi bấm gửi, kiểm tra bản ghi đã có trước khi gửi lại.
6. Dùng mục lục để nhảy nhóm. Có thể sao chép file cho mỗi đợt. Với luồng lặp ở cá nhân và studio, ghi `P ✓ / S ✓` bên cạnh mục hoặc theo bảng hành trình. Chỉ đánh dấu đạt khi cả hai phía áp dụng đều đúng.

## Chuẩn bị dữ liệu

| Ký hiệu       | Tài khoản hoặc dữ liệu cần có                                                                                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K             | Khách hàng, chủ dự án. Chuẩn bị thêm một khách khác để thử quyền.                                                                                                                              |
| P, P2         | Hai nhiếp ảnh gia nhận lịch cá nhân, có gói đang hoạt động.                                                                                                                                    |
| Q, T          | Quản lý studio A và thợ thuộc A. Dùng thêm studio B với vai trò khác, một thợ dự phòng và một tài khoản phụ để thử rời nhóm.                                                                   |
| X             | Người ngoài dự án và studio, không có quyền nội bộ.                                                                                                                                            |
| V, A          | Quản trị chỉ xem `admin_viewer` và quản trị toàn quyền `system_admin`. Ký hiệu **A** đứng một mình là người quản trị, **studio A** là đơn vị cung cấp.                                         |
| Gói           | Gói 2 giờ theo buổi giá 2.400.000 đồng, gói theo giờ, dịch vụ bổ sung, gói chọn 3 ảnh có lượt sửa, gói 0 ảnh chỉnh, gói in và album. Dùng giá tương đương nếu môi trường có sẵn gói khác.      |
| Ảnh và tệp    | 9 ảnh trở lên có ảnh dọc, ngang, vuông, toàn cảnh, cặp gần giống, ảnh có hoặc thiếu chú thích. Thêm ảnh chỉnh, tệp ZIP, tệp lớn, tệp lỗi, tên dài có dấu và tên trùng. Dùng ảnh được phép thử. |
| Dịch vụ ngoài | Hộp thư thử, thư mục Drive được chia sẻ, thư mục trống và thư mục giới hạn quyền. Nhập tệp từ Drive cần cấu hình riêng.                                                                        |
| Dữ liệu biên  | Thông báo dài và nhiều trang, tài khoản chưa có nội dung, báo cáo đang mở, đánh giá cần xem lại, lịch chờ, đã xác nhận, đang duyệt, đã giao và sát hạn.                                        |

### Sổ mã dự án và lịch

| Mẫu            | Dùng cho việc gì                                                                              | Mã dự án / mã lịch thực tế |
| -------------- | --------------------------------------------------------------------------------------------- | -------------------------- |
| DA-P           | K đặt P, sửa brief, duyệt ảnh, giao tệp, xác nhận thủ công, xin quyền dùng ảnh, lưu trữ       |                            |
| DA-S           | K đặt studio A, Q phân công T, chạy lại luồng chính, thử bàn giao Drive                       |                            |
| DA-N           | Ít nhất hai nhà cung cấp đủ điều kiện, hai lịch khác nhau, hai phòng trao đổi                 |                            |
| H1, H2, H3, H4 | Rút lời mời, từ chối, hủy có đồng thuận, lịch xung đột                                        |                            |
| D1, D2, D3     | Đã giao. D1 tạm dừng và tiếp tục, D2 khách xác nhận khi tạm dừng, D3 tự hoàn tất              |                            |
| Bản phụ        | Dự án trống để xóa, bộ phụ để ẩn, lịch duyệt ngay, gói in, album, gói không chọn ảnh, lịch cũ |                            |

**Tránh kẹt giữa lượt chạy.** Chuẩn bị trước lịch đã xác nhận trong giờ chụp, lịch quá hạn và lịch đã giao gần mốc 168 giờ. Nếu chỉ có lịch tương lai, chạy phần trước buổi chụp trên lịch mới rồi dùng lịch dựng sẵn để kiểm tra phần sau. Ghi rõ chỗ đổi mã. Không đổi đồng hồ máy để giả lập thời gian máy chủ. Không xác nhận hoàn tất D1–D3 trước mục TC.

## Hành trình chính cần đi hết

Ghi ✓ hoặc mã lỗi vào từng cột. Các bước đánh số bên dưới là thứ tự chạy, không phải mỗi bước một trạng thái lưu trong hệ thống.

| Bước | Hành động                                                           | Cá nhân DA-P | Studio DA-S |
| ---- | ------------------------------------------------------------------- | ------------ | ----------- |
| 1    | Chọn bên cung cấp, kiểm tra gói và lịch rảnh                        |              |             |
| 2    | Tạo dự án, xử lý lời mời đang chờ                                   |              |             |
| 3    | Gửi yêu cầu lần đầu, chốt đội ngũ và kiểm tra brief ban đầu         |              |             |
| 4    | Bên cung cấp yêu cầu chỉnh sửa kèm lý do                            |              |             |
| 5    | Khách gửi lại, đối chiếu thay đổi và lịch sử                        |              |             |
| 6    | Xác nhận đúng phiên bản, phân công thợ và tài nguyên nếu là studio  |              |             |
| 7    | Kiểm tra tiến độ và xác nhận đã chụp xong trên lịch đã chốt         |              |             |
| 8    | Tải và công bố ảnh xem trước                                        |              |             |
| 9    | Khách chọn ảnh, ghim ghi chú và gửi                                 |              |             |
| 10   | Yêu cầu chỉnh, thay ảnh và công bố vòng tiếp theo                   |              |             |
| 11   | Khách duyệt kết quả, bên cung cấp bàn giao                          |              |             |
| 12   | Khách tải ảnh, xác nhận hoàn tất và đánh giá                        |              |             |
| 13   | Thử xin quyền dùng ảnh khi đủ điều kiện, lưu trữ và khôi phục dự án |              |             |

Luồng trạng thái thông thường là `pending → confirmed → in_progress → proofing → delivered → completed`. Giai đoạn đang chụp được suy ra từ giờ bắt đầu. Không cần tìm nút bắt đầu riêng. Gửi lựa chọn, yêu cầu chỉnh, duyệt và giao là các hành động khác nhau.

**Thứ tự gợi ý** — Chuẩn bị TK đến PORT. Chạy XEM, TIM, CHAT rồi DA đến GIAO. Dùng MAU sau khi có ảnh hoàn tất. Thử TB trong suốt lượt chạy rồi kiểm tra KD, TC, QT. Đánh dấu giao diện ngay khi đi qua từng màn hình để khỏi phải dựng lại trạng thái. Các mục dùng chung một thao tác có thể đánh dấu cùng lúc nếu đã quan sát đủ kết quả.

## Mục lục kiểm thử

| Mã            | Nhóm                                            | Số mục |
| ------------- | ----------------------------------------------- | -----: |
| [TK](#tk)     | Tài khoản và phiên đăng nhập                    |     12 |
| [HS](#hs)     | Hồ sơ cá nhân và nhà cung cấp                   |      7 |
| [ST](#st)     | Studio và phân quyền thành viên                 |     12 |
| [GOI](#goi)   | Gói dịch vụ và dịch vụ bổ sung                  |      9 |
| [PORT](#port) | Soạn, đăng và quản lý bộ ảnh                    |     17 |
| [XEM](#xem)   | Bài đăng và trình xem ảnh                       |     18 |
| [TIM](#tim)   | Trang chủ, tìm kiếm và khám phá                 |     11 |
| [CHAT](#chat) | Hội thoại, trợ lý, gói đính kèm và báo giá      |     23 |
| [DA](#da)     | Dự án, thành viên và nhóm đủ điều kiện đặt lịch |     17 |
| [LICH](#lich) | Lịch rảnh, lịch bận và tạo yêu cầu              |     18 |
| [BR](#br)     | Yêu cầu chụp, sửa đổi và xác nhận               |     18 |
| [NHAN](#nhan) | Phân công studio và các nhánh hủy lịch          |     13 |
| [BUOI](#buoi) | Tiến độ và xác nhận buổi chụp                   |      9 |
| [TAI](#tai)   | Tải tệp, hủy, lỗi mạng và khôi phục             |     12 |
| [ANH](#anh)   | Gửi ảnh xem trước, chọn ảnh và phản hồi         |     24 |
| [BIEN](#bien) | Các loại gói và Google Drive                    |     12 |
| [GIAO](#giao) | Bàn giao, hoàn tất và đánh giá                  |     12 |
| [MAU](#mau)   | Xin quyền dùng ảnh và lưu trữ dự án             |     11 |
| [TB](#tb)     | Thông báo và liên kết đích                      |     10 |
| [KD](#kd)     | Báo cáo nội dung và kiểm duyệt                  |     15 |
| [TC](#tc)     | Tranh chấp và thời hạn hoàn tất                 |     10 |
| [QT](#qt)     | Quyền quản trị và cách ly dữ liệu               |      9 |
| [UI](#ui)     | Hiển thị, khả năng sử dụng và khôi phục         |     11 |

## TK

**Tài khoản và phiên đăng nhập**

Dùng trình duyệt riêng cho mỗi vai trò. Để sẵn một phiên khách chưa đăng nhập.

- [ ] **TK-01** · Khách mở /, `/home`, `/about` và các liên kết hỗ trợ, cộng đồng, quyền riêng tư ở chân trang → Mở đúng trang, quay lại được.
- [ ] **TK-02** · Khách mở liên kết riêng đến dự án, lịch, tin nhắn và thông báo → Yêu cầu đăng nhập trước khi hiện dữ liệu riêng.
- [ ] **TK-03** · Đăng ký bằng email sai, mật khẩu không đạt yêu cầu và tên người dùng đã có → Báo đúng trường, không tạo hồ sơ trùng.
- [ ] **TK-04** · Đăng ký bằng email thử nghiệm, chuyển Việt/Anh khi đang nhập → Giữ nội dung hợp lệ, chỉ gửi một yêu cầu khi bấm liên tiếp.
- [ ] **TK-05** · [M] Mở thư xác thực, thử gửi lại rồi mở liên kết cũ hoặc hết hạn → Liên kết hợp lệ đưa đến bước tiếp theo, lỗi có cách quay về đăng nhập.
- [ ] **TK-06** · Hoàn thiện hồ sơ lần đầu, thử tên đã được người khác lấy rồi đổi tên → Có thể sửa và tiếp tục, tải lại không bắt làm lại.
- [ ] **TK-07** · Thử sai mật khẩu rồi đăng nhập đúng từ đường dẫn riêng → Lỗi rõ ràng, vào đúng trang được phép, không quay vòng.
- [ ] **TK-08** · [M] Yêu cầu đặt lại mật khẩu, mở thư và lưu mật khẩu mới → Mật khẩu mới dùng được, mật khẩu cũ không còn dùng được.
- [ ] **TK-09** · Mở hai tab, đăng nhập rồi đăng xuất ở một tab → Tab còn lại cập nhật phiên, nút Quay lại không mở được dữ liệu cũ.
- [ ] **TK-10** · Đăng nhập tài khoản khác trên cùng trình duyệt → Không lẫn thông báo, đoạn chat, bản nháp riêng hay dữ liệu studio của phiên trước.
- [ ] **TK-11** · Đổi chủ đề và ngôn ngữ, tải lại rồi mở liên kết trực tiếp → Lựa chọn được giữ, tên ngôn ngữ không bị cắt.
- [ ] **TK-12** · Mở menu tài khoản, chọn Hồ sơ, Cài đặt, đổi mật khẩu trên tài khoản thử → Điều hướng đúng, kiểm tra mật khẩu sai và đúng, lưu thành công mới có hiệu lực.

## HS

**Hồ sơ cá nhân và nhà cung cấp**

Khách hàng K, nhiếp ảnh gia P và quản lý Q. Dùng thêm một hồ sơ chưa có ảnh.

- [ ] **HS-01** · K sửa tên hiển thị, tên người dùng, thông tin liên hệ được phép rồi tải lại → Giá trị hợp lệ còn nguyên, tên trùng bị chặn.
- [ ] **HS-02** · P tạo hoặc cập nhật hồ sơ nhiếp ảnh gia, giới thiệu, khu vực, thể loại và phong cách → Trang công khai phản ánh thay đổi đã lưu.
- [ ] **HS-03** · Thay avatar bằng ảnh dọc, điều chỉnh khung nếu có, hủy rồi lưu lại → Hủy giữ ảnh cũ, lưu cập nhật cả menu và hồ sơ.
- [ ] **HS-04** · Thử ảnh bìa ngang, xem lớn, đóng bằng Esc, thay hoặc gỡ ảnh → Đúng tỷ lệ, có ảnh mặc định hoặc chữ cái tên khi thiếu ảnh.
- [ ] **HS-05** · [L] Ngắt mạng lúc lưu hồ sơ, bật lại và thử lại → Không báo thành công giả, dữ liệu tạm không thay thế vĩnh viễn dữ liệu đã lưu.
- [ ] **HS-06** · Mở hồ sơ P và studio bằng phiên khác, vào tác phẩm, gói, lịch, đánh giá và nhắn tin → Đúng chủ thể, không có nút quản trị của chủ sở hữu.
- [ ] **HS-07** · K mở `/portfolio` và `/service-packages` khi chưa có quyền → Không tạo hoặc sửa nội dung nhà cung cấp.

## ST

**Studio và phân quyền thành viên**

Q quản lý studio A, T là thợ được phân công. Chuẩn bị studio B có quyền khác A và một tài khoản ngoài nhóm X.

- [ ] **ST-01** · Q mở `/studio`, thử tạo studio bằng dữ liệu thiếu rồi dữ liệu hợp lệ → Báo lỗi đúng, studio mới chỉ xuất hiện một lần.
- [ ] **ST-02** · Q cập nhật tên, tên người dùng, địa chỉ, mô tả, ảnh đại diện và ảnh bìa → Trang quản lý và hồ sơ công khai hiển thị thống nhất.
- [ ] **ST-03** · Q tìm thành viên bằng email hoặc tên người dùng, mời T → Đúng người, đúng vai trò, không mời trùng thành viên hiện tại.
- [ ] **ST-04** · T mở lời mời, thử từ chối một lời mời phụ và nhận lời mời A → Chỉ studio đã nhận xuất hiện trong danh sách được phép.
- [ ] **ST-05** · Q thử thu hồi lời mời còn chờ, đổi vai trò và gỡ tài khoản phụ → Hủy hộp xác nhận không đổi dữ liệu, xác nhận cập nhật đúng thành viên.
- [ ] **ST-06** · Q thử gỡ hoặc hạ quyền quản lý cuối cùng → Bị chặn, studio luôn còn quản lý.
- [ ] **ST-07** · Q mở thành viên có lịch đang phụ trách, thử gỡ hoặc đổi quyền → Hiện ràng buộc lịch, không làm mất phân công đang cần xử lý.
- [ ] **ST-08** · T mở studio và trang lịch → Xem đúng thông tin và phần việc được giao, không có quyền quản trị đội ngũ, gói hay hồ sơ ngoài vai trò.
- [ ] **ST-09** · Q tạo phòng và thiết bị thử nghiệm, tạm ngừng rồi kích hoạt lại → Chỉ tài nguyên phù hợp mới chọn được khi phân lịch, lịch cũ không mất dữ liệu.
- [ ] **ST-10** · Chuyển A → B → cá nhân, mở lại bằng F5 và Quay lại/Tiến tới → Tên, vai trò, lịch, gói, nhóm chat và dự án không lẫn nhau.
- [ ] **ST-11** · X mở URL nội bộ studio A → Không đọc được dữ liệu riêng, kể cả khi biết mã studio.
- [ ] **ST-12** · Tài khoản phụ rời studio sau khi hết ràng buộc, thử hủy rồi xác nhận → Chỉ mất quyền sau khi thành công, liên kết cũ không mở lại được.

## GOI

**Gói dịch vụ và dịch vụ bổ sung**

P dùng /service-packages. Q dùng Gói dịch vụ trong từng studio. Tạo gói trước khi kiểm tra tìm kiếm và đặt lịch.

- [ ] **GOI-01** · P và Q lần lượt tạo gói theo buổi, theo giờ và gói có sản phẩm in nếu hỗ trợ → Gói thuộc đúng cá nhân hoặc studio.
- [ ] **GOI-02** · Bỏ trống tên, nhập giá âm, thời lượng không hợp lệ, số ảnh chỉnh vượt tổng ảnh hoặc giới hạn vòng sai → Lỗi đúng trường, không lưu gói sai.
- [ ] **GOI-03** · Đặt tên dài, mô tả nhiều dòng, thể loại, đơn vị tính, số ảnh, hạn gửi ảnh và số lần chỉnh → Lưu, mở lại, đối chiếu với trang chi tiết công khai.
- [ ] **GOI-04** · Tạo dịch vụ bổ sung, sửa giá, chọn vào gói rồi bỏ chọn → Chỉ tính khoản đang chọn, không cộng lặp.
- [ ] **GOI-05** · Thêm ảnh minh họa hoặc liên kết bộ ảnh được phép, thay ảnh và đổi thứ tự nếu có → Thẻ gói và trang chi tiết hiển thị đúng ảnh, không vỡ tỷ lệ.
- [ ] **GOI-06** · Dùng K mở `/services/:id`, xem người cung cấp, giá, thời lượng, sản phẩm, lịch rảnh → Các nút hỏi và đặt đều giữ đúng gói.
- [ ] **GOI-07** · Sửa giá gói sau khi đã có một lịch thử → Lịch cũ giữ điều khoản đã chốt, lần đặt mới lấy giá hiện hành.
- [ ] **GOI-08** · Ngừng cung cấp một gói phụ, mở lại qua tìm kiếm, liên kết cũ và chat → Không tạo lịch mới từ gói đã ngừng, lịch có sẵn vẫn đọc được.
- [ ] **GOI-09** · Q chỉ có vai trò quản lý studio mở phần gói và tác phẩm → Tạo được nội dung của studio được quản lý, không gán nhầm cho tài khoản cá nhân.

## PORT

**Soạn, đăng và quản lý bộ ảnh**

PORT-01 · UI-01. Chạy một lần bằng P và một lần bằng Q. Giữ bộ công khai có ít nhất 9 ảnh cho phần xem ảnh.

- [ ] **PORT-01** · Mở `/portfolio/new` hoặc `/studio/:studioId/portfolio/new` → Đúng chủ sở hữu, có vùng chọn ảnh và trường mô tả mở sẵn.
- [ ] **PORT-02** · Nhập tên bộ, thể loại, mô tả nhiều dòng, thử để trống trường bắt buộc và nhập quá giới hạn → Lỗi cạnh trường, dữ liệu hợp lệ không mất.
- [ ] **PORT-03** · Lưu nháp chưa có ảnh nếu được phép, trở lại danh sách → Nháp chỉ chủ sở hữu thấy, chưa xuất hiện ngoài trang công khai.
- [ ] **PORT-04** · Chọn nhiều tệp bằng hộp chọn, kéo thả thêm trên máy tính, chọn từ thư viện trên điện thoại → Tổng số, thứ tự, tên tệp và ảnh thu nhỏ khớp.
- [ ] **PORT-05** · Chọn từng ảnh để điền mô tả, thẻ, nguồn, ghi công, giấy phép và loại ảnh khi có → Đổi ảnh không chép nhầm dữ liệu.
- [ ] **PORT-06** · Chép mô tả sang ảnh còn trống → Ảnh có nội dung riêng giữ nguyên, số ảnh được cập nhật chính xác.
- [ ] **PORT-07** · Chọn ảnh bìa khác, bỏ một ảnh giữa danh sách rồi bỏ ảnh đang làm bìa → Không trỏ tới ảnh đã bỏ, số ảnh và bìa hợp lệ.
- [ ] **PORT-08** · Tải lại khi đang soạn rồi khôi phục nháp cục bộ → Tên, mô tả, tệp và ghi chú phục hồi đúng tài khoản, đúng studio.
- [ ] **PORT-09** · Thử bỏ nháp cục bộ trên bộ phụ → Chỉ nháp đã chọn bị bỏ, không xóa bộ đã lưu trên máy chủ.
- [ ] **PORT-10** · [L] Cho một tệp tải thất bại, giữ các ảnh còn lại, thử lại tệp lỗi → Chỉ một bộ ảnh được tạo, không nhân đôi ảnh đã thành công.
- [ ] **PORT-11** · Bật đăng sau khi tải đủ ảnh, ngắt một tệp rồi thử lại → Không đăng bộ thiếu ảnh, chỉ công khai khi thao tác hoàn tất.
- [ ] **PORT-12** · Mở bộ đã lưu, sửa tên, thể loại, mô tả, thêm ảnh → Trang đăng và danh sách cập nhật sau khi lưu.
- [ ] **PORT-13** · Mở ảnh bằng quyền chủ sở hữu, sửa mô tả sai rồi sửa đúng → Lỗi không đóng mất nội dung, lưu xong thấy chú thích mới.
- [ ] **PORT-14** · Chọn làm bìa, chuyển ảnh lên hoặc xuống, thử ở đầu và cuối danh sách → Không vượt biên, tải lại giữ đúng thứ tự, bìa và ảnh hiện tại.
- [ ] **PORT-15** · Xóa một ảnh phụ, lần đầu hủy, lần sau xác nhận → Chỉ ảnh đó biến mất, bộ đếm và điều hướng còn đúng.
- [ ] **PORT-16** · Chuyển bộ phụ giữa nháp và công khai, thử xóa bộ phụ → Chỉ nội dung công khai truy cập được bằng phiên khách, xóa không ảnh hưởng bộ chính.
- [ ] **PORT-17** · X mở đường dẫn chỉnh sửa của P và studio A → Không thấy ảnh nháp, nút sửa hoặc dữ liệu quản lý riêng.

## XEM

**Bài đăng và trình xem ảnh**

PORT-02 · Ưu tiên cao. Thử từ bộ ảnh, hồ sơ, Khám phá và liên kết trực tiếp. Giữ một bộ 1 ảnh và một bộ từ 9 ảnh.

- [ ] **XEM-01** · Mở bài đăng công khai → Tác giả, ngày đăng khi có, tên bộ, mô tả, thể loại, thẻ và tổng số ảnh nằm trước lưới.
- [ ] **XEM-02** · Cuộn đến giữa trang rồi mở ảnh dọc, ngang, vuông và toàn cảnh → Ban đầu vừa khung, không méo, không cắt, không tự bật toàn màn hình trình duyệt.
- [ ] **XEM-03** · Trên máy tính kiểm tra chiều rộng hai vùng → Vùng ảnh khoảng 72%, bảng thông tin khoảng 28%, không dồn nội dung xuống chân ảnh.
- [ ] **XEM-04** · Đối chiếu bảng thông tin với dữ liệu đã nhập → Đúng avatar hoặc chữ cái thay thế, tên, ngày, tiêu đề, mô tả bộ, thể loại, thẻ ảnh, chú thích riêng và liên kết về bộ.
- [ ] **XEM-05** · Đổi sang ảnh không có chú thích hoặc thẻ → Không giữ chú thích ảnh trước, không tự tạo dữ liệu thiếu.
- [ ] **XEM-06** · Bấm trước, sau và phím ← → qua ảnh 7, 8, 9 rồi vòng về đầu → Ảnh, URL, bộ đếm, thẻ và chú thích đổi cùng nhau, bảng thông tin vẫn hiện.
- [ ] **XEM-07** · Bấm ảnh thu nhỏ ở xa, kiểm tra ảnh hiện tại và cuộn dải ảnh → Đúng ảnh đang chọn, không làm cuộn nền.
- [ ] **XEM-08** · Mở bộ chỉ có một ảnh → Không có nút điều hướng thừa, vẫn xem được nội dung và đóng.
- [ ] **XEM-09** · Phóng to, kéo hoặc cuộn trong ảnh, thu nhỏ và đưa về vừa khung → Không vượt giới hạn, ảnh vẫn giữ tỷ lệ.
- [ ] **XEM-10** · Phóng to rồi chuyển bằng nút, ảnh thu nhỏ hoặc vuốt → Ảnh mới trở về 100% vừa khung.
- [ ] **XEM-11** · Bấm toàn màn hình khi trình duyệt hỗ trợ rồi thoát → Chỉ bật sau thao tác chủ động, trở về đúng ảnh và bảng thông tin.
- [ ] **XEM-12** · Mở menu dấu ba chấm, sao chép liên kết, dán sang tab khác → Đúng bộ hoặc đúng ảnh đang xem, có phản hồi nếu trình duyệt chặn clipboard.
- [ ] **XEM-13** · K mở Báo cáo nội dung, hủy bằng Esc → Hộp báo cáo đóng trước, vẫn xem đúng ảnh. Khách chưa đăng nhập không gửi được báo cáo.
- [ ] **XEM-14** · Bấm tên tác giả và Xem album ở các lần mở riêng → Tới đúng hồ sơ và bộ cha, giữ ngữ cảnh dự án khi có.
- [ ] **XEM-15** · Đóng bằng nút đóng, Esc và nút Quay lại ở ba lần mở từ lưới → Về đúng trang, bộ lọc và vị trí cuộn, không phải lùi qua từng ảnh.
- [ ] **XEM-16** · Mở URL ảnh trực tiếp, tải lại và đóng → Còn trang chi tiết ảnh để xem nguồn, ghi công, thẻ và các ảnh cùng bộ, không điều hướng ra ngoài ứng dụng.
- [ ] **XEM-17** · Trên điện thoại vuốt trái/phải, cuộn mô tả dài rồi thử menu → Vuốt ngang đổi ảnh, cuộn dọc đọc được cả hai mô tả và liên kết về bộ.
- [ ] **XEM-18** · [L] Mở ảnh lỗi tải, ảnh đã ẩn hoặc bị xóa → Có phản hồi phù hợp, tải lại khi có thể, không lộ ảnh riêng hay kẹt trong trình xem.

## TIM

**Trang chủ, tìm kiếm và khám phá**

Dùng gói đang hoạt động và bộ ảnh công khai ở trên. Thử cả khách chưa đăng nhập và K.

- [ ] **TIM-01** · Mở trang chủ, chọn từng thể loại trên vòng xoay, cuộn lên xuống rồi nhấn liên tiếp → Đúng mục đã chọn, không kẹt hiệu ứng hay chặn cuộn.
- [ ] **TIM-02** · Mở `/explore`, `/inspiration`, `/photographers` và `/studios` → Hiện đúng loại kết quả, chuyển chế độ không trộn danh sách.
- [ ] **TIM-03** · Tìm theo tên có dấu, @tên người dùng và email thử nghiệm → Gợi ý đúng đối tượng được phép, chọn kết quả mở đúng hồ sơ.
- [ ] **TIM-04** · Nhập từ khóa không khớp rồi xóa → Có trạng thái rỗng và cách đổi bộ lọc, kết quả quay lại.
- [ ] **TIM-05** · Lọc theo thể loại, địa điểm, khoảng giá và sắp xếp theo các lựa chọn có sẵn → Kết quả khớp, đặt lại xóa điều kiện.
- [ ] **TIM-06** · Thử giá âm, khoảng giá đảo ngược và thay giá khi chưa áp dụng → Không truy vấn sai, bản nhập không mất khi đổi điều kiện khác.
- [ ] **TIM-07** · Mở bộ lọc thẻ, chọn nhiều thẻ rồi hủy, sau đó mở lại và áp dụng → Chỉ thay kết quả khi áp dụng, URL phản ánh bộ lọc đã chọn.
- [ ] **TIM-08** · Chọn thẻ từ trang chi tiết ảnh, bật/tắt giới hạn theo tác giả → Giữ đúng thẻ, chỉ thay phạm vi người chụp.
- [ ] **TIM-09** · Cuộn tải nhiều trang tới cuối, thử danh sách có số ảnh vừa đủ một trang → Không lặp, không tải vô hạn, ảnh chậm không làm nhảy lưới.
- [ ] **TIM-10** · Mở kết quả ở xa đầu danh sách rồi quay lại, tải lại URL có bộ lọc → Khôi phục kết quả và vị trí khi quay lại, giữ điều kiện khi tải lại.
- [ ] **TIM-11** · Trên di động mở và đóng bộ lọc, chuyển tab, chọn gói hoặc xem hồ sơ → Kết quả và nút thao tác không bị che bởi thanh điều hướng.

## CHAT

**Hội thoại, trợ lý, gói đính kèm và báo giá**

MSG-07 · MSG-08 · MSG-09. K và P mở hai phiên. Kiểm tra thêm hội thoại K với studio A.

- [ ] **CHAT-01** · K nhấn nhắn tin từ hồ sơ và nhấn lại từ cùng hồ sơ → Tái sử dụng hội thoại đã có, không tự gửi nội dung.
- [ ] **CHAT-02** · K hỏi về gói hoặc khung giờ còn trống → Trình soạn điền ngữ cảnh, giữ nháp đang có và không tự gửi.
- [ ] **CHAT-03** · Mở chat nổi, nhập nháp, chuyển sang trang Tin nhắn rồi quay lại → Đúng người nhận, nháp và lịch sử giữ nguyên, không nhân đôi tin.
- [ ] **CHAT-04** · Mở `/messages`, đổi Cá nhân và Nhóm làm việc → Froom đứng đầu danh sách cá nhân khi không lọc, không lẫn vào phòng nội bộ.
- [ ] **CHAT-05** · Gửi tin khác, nhận tin mới, tải lại → Froom vẫn đứng đầu, các hội thoại khác sắp theo hoạt động và dấu chưa đọc cập nhật.
- [ ] **CHAT-06** · Tìm người, studio hoặc tên dự án có trong danh sách, thử chuỗi không khớp → Hiện kết quả phù hợp hoặc trạng thái rỗng, xóa tìm kiếm phục hồi danh sách.
- [ ] **CHAT-07** · Gõ tiếng Việt bằng bộ gõ, xuống dòng bằng Shift+Enter, gửi bằng Enter và nút gửi → Không gửi khi đang ghép dấu, tin chỉ gửi một lần.
- [ ] **CHAT-08** · Thử tin chỉ có khoảng trắng, tin nhiều dòng và văn bản quá dài → Không gửi tin rỗng hoặc vượt giới hạn, ô nhập vẫn dùng được.
- [ ] **CHAT-09** · Gửi ảnh kèm lời nhắn, thử gỡ trước khi gửi rồi chọn lại → Xem trước đúng ảnh, người nhận mở ảnh lớn và đóng về đúng hội thoại.
- [ ] **CHAT-10** · [L] Gửi khi mạng chậm, nhập tin kế tiếp và thử gửi lại tin lỗi → Tin lỗi có cách thử lại hoặc bỏ, không xóa nháp mới hay tạo tin trùng.
- [ ] **CHAT-11** · Kéo lên xem tin cũ rồi nhận tin mới, chuyển hội thoại và quay lại → Đúng lịch sử, không nhảy sang người khác hoặc trộn ảnh.
- [ ] **CHAT-12** · P mở thao tác đính kèm gói, chọn gói, sửa lời nhắn, gỡ rồi thêm lại → Đúng tên, nhà cung cấp, điều khoản hiện có, không làm mất lời nhắn.
- [ ] **CHAT-13** · P gửi gói, K mở thẻ từ chat nổi và trang tin nhắn → Thẻ đọc rõ ở hai giao diện, bấm Xem gói mở đúng dịch vụ.
- [ ] **CHAT-14** · Sửa hoặc ngừng gói phụ sau khi gửi, thử tin cũ chứa đường dẫn gói → Giữ nguyên nội dung tin cũ, phân biệt chi tiết hiện tại, gói ngừng hoặc không còn truy cập được.
- [ ] **CHAT-15** · P tạo báo giá riêng có số lượng và đơn giá, thử thiếu dữ liệu → Chỉ bên cung cấp tạo được, đúng hội thoại, K thấy đúng điều khoản.
- [ ] **CHAT-16** · [L] Gửi báo giá khi mất kết nối, thử lại → Có thể phục hồi bản nhập, không tạo hai báo giá thành công.
- [ ] **CHAT-17** · K tạo lịch từ báo giá mới nhất, thử lại báo giá đã dùng hoặc đã bị thay → Giữ đúng số lượng và giá, không đặt lại từ báo giá không còn hiệu lực.
- [ ] **CHAT-18** · Q trả lời K với tư cách studio A → K thấy đúng danh tính studio, nội dung không sang B hoặc nhóm nội bộ.
- [ ] **CHAT-19** · T mở nhóm nội bộ, gửi tin và kiểm tra từ K → K không thấy phòng nội bộ, phòng nội bộ không có thao tác báo giá hoặc đặt lịch cho khách.
- [ ] **CHAT-20** · Trên điện thoại mở hội thoại, bật bàn phím, gửi rồi bấm trở về → Ô nhập và nút gửi còn thấy, danh sách và bộ lọc được phục hồi.
- [ ] **CHAT-21** · [L] Để phiên hết hạn hoặc mất kết nối rồi mở lại chat → Có trạng thái kết nối, phục hồi hoặc yêu cầu đăng nhập lại, không mất nháp.
- [ ] **CHAT-22** · [F] Mở Froom, gửi câu hỏi, bắt đầu cuộc trò chuyện mới rồi tải lại → Đúng luồng hỗ trợ, không gửi tin vào hội thoại người dùng.
- [ ] **CHAT-23** · [F] Bấm câu hỏi gợi ý, theo liên kết nguồn nếu có, thử câu hỏi ngoài phạm vi và lỗi kết nối → Đích trong ứng dụng đúng, có cách hỏi lại, không tự ghi thay đổi vào lịch.

## DA

**Dự án, thành viên và nhóm đủ điều kiện đặt lịch**

PRJ-04 · PRJ-05 · PRJ-07. Tạo DA-P cho luồng cá nhân, DA-S cho studio, DA-N cho nhiều lịch. Dùng dự án khác để thử xóa.

- [ ] **DA-01** · K vào `/projects`, thử tạo thiếu tên, sau đó nhập tên, ý tưởng và ảnh tham khảo nếu có → Chỉ tạo một dự án hợp lệ, mở được bằng URL thật sau F5.
- [ ] **DA-02** · K mở danh sách, thử lọc và sắp theo cập nhật, việc cần làm, ngày chụp, tên → Đúng thứ tự, đúng chủ sở hữu và trạng thái.
- [ ] **DA-03** · K tìm tài khoản bằng email hoặc tên người dùng, mời P và P2 vào DA-N → Không mời trùng hoặc mời chính mình, lời mời chờ có trạng thái rõ.
  - Trên dự án cá nhân phụ, tìm studio theo tên hoặc tên tài khoản. Mời cả studio và một nhiếp ảnh gia. Kiểm tra hai cột bên thực hiện và khách hàng, trạng thái chờ và thao tác thu hồi từng lời mời.
  - Mở chuông và mục Lời mời trong Dự án của bạn bằng tài khoản quản lý studio. Kiểm tra tên studio, nhận lời và mở nhóm chat. Chưa nhận lời thì chưa được xem dự án.
  - Sau khi cả hai nhận lời, K mở Xem hồ sơ và Chọn gói dịch vụ của từng bên. Kiểm tra đúng hồ sơ, gói, giá và dự án gốc trên biểu mẫu. Gửi lần lượt hai yêu cầu, kiểm tra hai lịch riêng trên cùng dự án và không tự thêm hồ sơ cá nhân của quản lý.
- [ ] **DA-04** · P2 mở URL trước khi nhận lời, sau đó thử từ chối hoặc để K thu hồi trên dự án phụ → Không truy cập dữ liệu chỉ dành cho thành viên.
- [ ] **DA-05** · P nhận lời, mở thông tin, nhóm chat và Cài đặt dự án khi chưa có lịch → Thấy vai trò của mình, không có quyền mời, gỡ thành viên hay xóa dự án chung.
- [ ] **DA-06** · K thử đặt khi còn lời mời nhiếp ảnh gia đang chờ → Bị chặn kể cả khi đặt người khác. Cho P2 nhận lời trước lần đặt chính thức.
- [ ] **DA-07** · K bắt đầu đặt lần đầu, mở hộp chốt đội ngũ rồi bấm Quay lại → Không khóa đội ngũ, không tạo lịch, không mất dữ liệu đã nhập.
- [ ] **DA-08** · [L] Thử gửi yêu cầu đầu tiên khi mạng lỗi hoặc khung giờ vừa bị chiếm → Kiểm tra lại danh sách trước khi gửi lại, không có lịch, brief hay trạng thái khóa dở dang.
- [ ] **DA-09** · Gửi lần đầu thành công trên DA-N → Khóa danh sách nhà cung cấp đủ điều kiện, gồm bên được đặt cùng các nhiếp ảnh gia và studio đã nhận lời. Việc đặt không tự cấp quyền thành viên dự án.
- [ ] **DA-10** · Thử thêm nhà cung cấp ngoài danh sách sau khi khóa → Không đặt được, giao diện hướng dẫn tạo dự án phù hợp.
- [ ] **DA-11** · Đặt P2 còn đủ điều kiện trong DA-N, thử đặt trùng P đang có lịch hiệu lực → Cho phép lịch khác nhà cung cấp, chặn hợp đồng trùng kể cả khi lịch trước đã hoàn tất.
- [ ] **DA-12** · Trên dự án phụ đã khóa, gỡ một thành viên rồi thử đặt lại người đó → Không tự mở khóa hoặc cho phép đặt người đã rời, các lịch cũ không bị xóa.
- [ ] **DA-13** · Mở dự án có hai lịch, chọn Xem lịch chụp lần lượt từng bên → Trang cuộn hoặc đặt tiêu điểm tại đúng lịch, giá, brief và ảnh đổi theo lịch.
- [ ] **DA-14** · Chuyển tab thông tin, ảnh và cài đặt, thử F5, Quay lại/Tiến tới, URL chứa mã lịch không thuộc dự án → Không lẫn lịch và không lộ dữ liệu khác.
- [ ] **DA-15** · Nhấn Trao đổi dự án khi có một phòng, nhiều phòng và chưa có phòng đủ quyền → Vào đúng phòng hoặc hiện lựa chọn thích hợp, không tạo phòng trùng.
- [ ] **DA-16** · Q mở dự án từ studio rồi vào lịch và chat → Vẫn ở ngữ cảnh đúng studio, không mở nhầm phòng cá nhân cùng tên.
- [ ] **DA-17** · K vào Cài đặt dự án, thử hủy rồi xác nhận xóa trên hai dự án phụ, một chưa có lịch và một chỉ có lịch đã từ chối → Xóa đúng dự án. Nếu còn bất kỳ lịch nào ở trạng thái khác thì không cho xóa.
  - Trên một dự án khác, P mở lịch bị từ chối từ trang dự án, vào Cài đặt dự án → Xóa khỏi danh sách của tôi. Thử hủy rồi xác nhận → Dự án biến mất khỏi danh sách hiện tại và lưu trữ của P. K vẫn thấy dự án và lịch sử.
  - K đặt lại P trong dự án vừa gỡ → P thấy lại dự án và không thể gỡ khi có lịch mới đang chờ.

## LICH

**Lịch rảnh, lịch bận và tạo yêu cầu**

BKG-14 · PRJ-04. Dùng hai bộ dữ liệu độc lập cho DA-P và DA-S. Các hành động chốt đội ngũ ở mục DA có thể kiểm tra cùng bước gửi tại đây.

- [ ] **LICH-01** · P và Q mở lịch tháng, chuyển tháng, chọn ngày rảnh rồi ngày bận → Ngày có lịch được đánh dấu, trục thời gian khớp ngày đang chọn.
- [ ] **LICH-02** · Tạo khoảng bận cá nhân và khoảng bận phòng hoặc thiết bị, thử giờ kết thúc trước giờ bắt đầu → Chỉ lưu khoảng hợp lệ, không lưu trùng.
- [ ] **LICH-03** · Thử khoảng bận đè lịch đã giữ, sau đó gỡ khoảng bận thử → Báo xung đột phù hợp, giờ được giải phóng sau khi gỡ thành công.
- [ ] **LICH-04** · K xem lịch công khai P và studio → Phân biệt ngày trống, bận và giờ còn nhận lịch, không lộ tên khách hoặc ghi chú nội bộ.
- [ ] **LICH-05** · Mở đặt lịch từ gói, từ dự án, từ tư vấn giờ trống và từ chat → Đúng bên cung cấp, gói, dự án hoặc giờ đã chọn, không tự gửi.
- [ ] **LICH-06** · Mở `/bookings/new` khi thiếu gói hoặc gói không còn khả dụng → Có hướng xử lý, không tạo yêu cầu sai chủ thể hoặc sai giá.
- [ ] **LICH-07** · Chọn tạo dự án mới, chuyển sang dự án đã có rồi quay lại → Không trộn tên, ý tưởng, ghi chú và ảnh tham khảo giữa các dự án.
- [ ] **LICH-08** · Để trống trường bắt buộc, nhập ngày quá khứ và số lượng ngoài giới hạn → Có tóm tắt lỗi và lỗi tại trường, sửa xong gửi được.
- [ ] **LICH-09** · Chọn giờ bắt đầu theo UTC+7, thử 23:30 với gói 120 phút → Giờ kết thúc 01:30 ngày hôm sau, không chỉnh tay trường tự tính.
- [ ] **LICH-10** · Thử gói 2 giờ giá 2.400.000 đồng theo buổi với số lượng 2, không phụ phí → Tổng tiền 4.800.000 đồng, thời lượng vẫn 2 giờ.
- [ ] **LICH-11** · Thử gói theo giờ, đổi số giờ rồi thêm và bỏ dịch vụ bổ sung → Giờ kết thúc, hạn liên quan và tổng tiền cập nhật theo điều khoản, phụ phí cố định không bị nhân sai.
- [ ] **LICH-12** · Đặt từ báo giá, đối chiếu gói gốc và số lượng đã báo → Không tự lấy lại đơn giá hoặc thời lượng sai từ danh mục công khai.
- [ ] **LICH-13** · Đổi giờ khiến lịch vượt khung đã hỏi → Cảnh báo và yêu cầu xác nhận nếu có, đổi lần nữa không dùng lại xác nhận cũ.
- [ ] **LICH-14** · Nhập yêu cầu bàn giao, số người với thể loại thích hợp, thêm và gỡ ảnh tham khảo → Dữ liệu chuyển đúng vào yêu cầu và brief đầu tiên.
- [ ] **LICH-15** · Tải lại khi đang nhập, khôi phục đúng bản nháp rồi mở ở tài khoản khác → Không lộ nháp giữa người dùng.
- [ ] **LICH-16** · Kiểm tra 375, 768 và 1366 px → Trên máy tính biểu mẫu và phần tổng kết nằm cạnh nhau, trên điện thoại thấy gói trước khi nhập, nút gửi ở cuối.
- [ ] **LICH-17** · Bấm gửi, xem lại cảnh báo chốt đội ngũ, thử thoát rồi mở lại và đồng ý → Chỉ một yêu cầu chờ xác nhận, có mã lịch, dự án và phiên bản brief.
- [ ] **LICH-18** · K và P hoặc Q cùng mở lịch từ danh sách, dự án, tin nhắn và thông báo → Cùng mã lịch, giá, giờ và trạng thái. Lịch mới không xuất hiện trong studio khác.

## BR

**Yêu cầu chụp, sửa đổi và xác nhận**

BKG-07 · BKG-08 · BKG-11 · BKG-12 · BKG-15. Thực hiện trước giờ chụp. Dùng ít nhất ba phiên bản để thử lịch sử.

- [ ] **BR-01** · K mở lời mời đã gửi khi còn chờ, sửa nội dung rồi lưu → Thấy phiên bản tiếp theo, đúng dự án, không tạo thêm lịch.
- [ ] **BR-02** · P hoặc Q mở yêu cầu mới, chọn yêu cầu sửa → Hộp nhập lý do hiện được cả khi vào từ studio.
- [ ] **BR-03** · Thử lý do trống, toàn khoảng trắng, đóng rồi mở lại → Không gửi lý do rỗng, không đổi trạng thái khi hủy.
- [ ] **BR-04** · Gửi lý do cụ thể như đổi địa điểm → Đúng đề xuất chuyển sang cần chỉnh sửa, K xem được lý do, không xác nhận nhầm bản đã đóng.
- [ ] **BR-05** · Mở cùng brief ở hai tab, để một tab gửi bản mới khi tab kia đang yêu cầu sửa hoặc duyệt → Từ chối thao tác cũ, không áp lý do hoặc phê duyệt vào bản mới.
- [ ] **BR-06** · K mở chỉnh sửa trên máy tính và điện thoại → Có ý tưởng, thời gian, địa điểm, nhân sự, kế hoạch chụp, ghi chú và ảnh tham khảo theo quyền.
- [ ] **BR-07** · Đổi loại địa điểm, địa chỉ, số người, ê-kíp, yêu cầu bàn giao và giờ bắt đầu → Lưu xong hiện đúng giá trị, giữ trường không sửa.
- [ ] **BR-08** · Thử thay số lượng khi hợp đồng cho phép, thử gói có điều khoản cố định → Tính lại giá và sản phẩm từ điều khoản đã lưu, không sửa được phần bị khóa.
- [ ] **BR-09** · Nhập nhiều dòng cho khung hình, ánh sáng và chuẩn bị, thêm hai ảnh rồi gỡ một → Nội dung và ảnh còn lại được giữ sau khi mở lại.
- [ ] **BR-10** · Nhập dữ liệu sai hoặc giờ xung đột, thử lưu khi ảnh đang tải → Không tạo phiên bản lỗi, còn nội dung để chỉnh.
- [ ] **BR-11** · Gửi bản mới, đối chiếu các hàng Trước đó và Đề xuất → Chỉ trường thay đổi được nêu, chữ dài đọc được, giá trị bị xóa không lẫn với chưa đổi.
- [ ] **BR-12** · Thử thêm, bớt hoặc đổi thứ tự ảnh tham khảo → Đúng ảnh thêm và gỡ, không tính lại toàn bộ ảnh cũ thành ảnh mới.
- [ ] **BR-13** · Mở bản thỏa thuận hiện tại và toàn bộ đề xuất → Hai nội dung tách biệt, chưa đủ phê duyệt thì thỏa thuận cũ còn hiệu lực.
- [ ] **BR-14** · Mở lịch sử từ phiên bản gần nhất về bản đầu → Đúng số phiên bản, thời điểm, trạng thái, tác giả khi có và lý do yêu cầu sửa.
- [ ] **BR-15** · Chuyển giữa xem thay đổi và toàn bộ phiên bản có bản trước → Không lặp đoạn gạch xóa, bản đầu không có so sánh vô nghĩa.
- [ ] **BR-16** · K duyệt bản do bên kia đề xuất nếu cần, P xác nhận đúng bản khách đã duyệt → Lịch chuyển sang đã xác nhận, không duyệt phiên bản đã thay thế.
- [ ] **BR-17** · Sau xác nhận nhưng trước giờ chụp, đề xuất đổi lịch và duyệt ở phía còn lại → Chỉ đổi thỏa thuận khi đủ điều kiện, kiểm tra lịch bận mới và cũ.
- [ ] **BR-18** · So sánh `/bookings/:id` với `/studio/:studioId/bookings/:id` bằng các vai trò hợp lệ → Cùng thông tin cốt lõi, giá, hạn và tiến độ, nút khác nhau đúng quyền.

## NHAN

**Phân công studio và các nhánh hủy lịch**

Dùng DA-S cho phân công. Dùng các lịch phụ H1–H4 để thử hủy, từ chối và xung đột. Giữ DA-P và DA-S hoạt động cho phần tiếp theo.

- [ ] **NHAN-01** · Q mở xác nhận lịch DA-S, thử thiếu nhân sự bắt buộc → Không chốt khi chưa đủ điều kiện.
- [ ] **NHAN-02** · Q chọn thợ và tài nguyên còn trống, xác nhận lịch → Giữ chỗ đúng khung giờ, T thấy lịch của mình, K thấy thông tin được phép.
- [ ] **NHAN-03** · Q thử dùng cùng người hoặc phòng đã bận cho H4 trùng giờ → Báo xung đột, không làm thay đổi DA-S hoặc giữ chỗ dở dang.
- [ ] **NHAN-04** · Q đổi người và tài nguyên, thử thiếu lý do, hủy rồi xác nhận hợp lệ → Phân công mới có hiệu lực sau thành công, chỗ cũ được xử lý đúng, lịch không mất.
- [ ] **NHAN-05** · T kiểm tra lại bằng tài khoản cũ và mới sau đổi phân công → Danh sách và quyền theo nhiệm vụ cập nhật, không tự trở thành nhà cung cấp riêng của dự án.
- [ ] **NHAN-06** · Q ghi nhận người thực tế tham gia khi lịch đã sang giai đoạn cho phép → Tải lại thấy đúng ê-kíp, không sinh lịch thứ hai.
- [ ] **NHAN-07** · H1 đang chờ, K rút lời mời trước giờ chụp, thử thiếu lý do rồi xác nhận → Chuyển đã hủy, P không xác nhận được nữa.
- [ ] **NHAN-08** · H2 đang chờ, P hoặc Q từ chối có lý do → Đúng trạng thái từ chối, không còn chiếm lịch hoạt động, không mở quy trình duyệt ảnh.
- [ ] **NHAN-09** · H3 đã xác nhận nhưng chưa tới giờ, K đề nghị hủy → Hiện lý do và bên đang chờ, K không tự chấp thuận đề nghị của mình.
- [ ] **NHAN-10** · P hoặc Q từ chối đề nghị hủy H3 → Lịch vẫn đã xác nhận, thông tin và giữ chỗ không bị mất.
- [ ] **NHAN-11** · Tạo đề nghị hủy mới từ chiều ngược lại, bên kia đồng ý → H3 chuyển đã hủy, không còn thao tác thực hiện chụp.
- [ ] **NHAN-12** · Thử đặt lại người đủ điều kiện sau khi hợp đồng trước bị hủy hoặc từ chối → Không bị coi là đặt trùng hợp đồng hiệu lực, không mở khóa toàn đội.
- [ ] **NHAN-13** · [T] Đến giờ chụp rồi thử sửa lời mời, đổi thỏa thuận hoặc đề nghị hủy trước giờ → Không cho thao tác đã quá hạn, kể cả từ tab cũ.

## BUOI

**Tiến độ và xác nhận buổi chụp**

BKG-10 · BKG-13. Chuẩn bị bốn lịch đã chốt riêng cho BUOI-02 đến BUOI-05. Tính các mốc theo giờ máy chủ.

- [ ] **BUOI-01** · Mở lịch cá nhân và studio đang chờ hoặc đã xác nhận → Đúng bước hiện tại, số bước, người cần hành động và thời gian chụp.
- [ ] **BUOI-02** · [T] Trước giờ bắt đầu, P mở lịch đang chờ và lịch đã chốt → Cả hai đều chưa cho xác nhận chụp xong. Lịch đã chốt vẫn cho đề nghị hủy.
- [ ] **BUOI-03** · [T] Đúng hoặc sau giờ bắt đầu nhưng trước giờ kết thúc, P xác nhận buổi chụp thử đã thực sự xong → Chuyển sang chuẩn bị ảnh, không tự sửa giờ bắt đầu và kết thúc đã thỏa thuận.
- [ ] **BUOI-04** · [T] Sau giờ kết thúc nhưng chưa đủ 24 giờ, bên cung cấp có quyền xác nhận → Chuyển đúng một lần, không sinh hai bộ ảnh khi bấm liên tiếp.
- [ ] **BUOI-05** · [T] Sau giờ kết thúc ít nhất 24 giờ và sau lần kiểm tra lịch tự động, mở lịch đã chốt → Lịch không tự hủy, phòng vẫn mở. Bên cung cấp xác nhận đã chụp thành công, giờ hẹn giữ nguyên.
- [ ] **BUOI-06** · K hoặc người ngoài thử xác nhận chụp xong thay bên cung cấp → Không có quyền thay đổi giai đoạn.
- [ ] **BUOI-07** · Theo dõi lịch qua gửi ảnh, chọn ảnh, chỉnh sửa, bàn giao và hoàn tất → Đúng bước, đúng vòng và bên cần thao tác sau mỗi lần tải lại.
- [ ] **BUOI-08** · [T] Mở lịch gần hạn và quá hạn gửi ảnh, chọn ảnh hoặc giao ảnh → Đúng loại hạn, mốc giờ và cảnh báo, không tự bỏ qua bước duyệt.
- [ ] **BUOI-09** · So sánh gói có chọn ảnh với album hoặc hạn mức bằng 0 → Chỉ gói cần chọn ảnh mới có bước chọn, trạng thái hủy và từ chối không hiện tiến độ đang làm.
- [ ] **BUOI-10** · Đến giờ, khách vắng mặt. P báo sự cố hai lần → Chỉ nhận một phản ánh đang mở. Lịch giữ nguyên đến khi quản trị viên xem xét.
- [ ] **BUOI-11** · Quản trị viên mở phản ánh, nhập lý do và xác nhận hủy lịch chưa bàn giao → Phòng đóng, lịch được giải phóng. Người gửi xem được kết quả. Tài khoản chỉ xem không được đọc phản ánh.
- [ ] **BUOI-12** · Studio phân công hai người, chỉ một người đến chụp → Quản lý xác nhận riêng người có mặt trước khi gửi ảnh xem trước. Chỉ người này được tính tham gia.
- [ ] **BUOI-13** · Khách báo chưa nhận ảnh hoặc không mở được liên kết bàn giao → Phản ánh chuyển cho quản trị viên. Khi đã bàn giao, chỉ thao tác tạm dừng mới ngắt bộ đếm hoàn tất.

## TAI

**Tải tệp, hủy, lỗi mạng và khôi phục**

MEDIA-01 · UPLOAD-01. Dùng bộ dữ liệu phụ, bật mạng chậm trong công cụ trình duyệt. Lặp các phép thử tại từng vị trí cuối mục theo điều khiển thực tế.

- [ ] **TAI-01** · Chọn tệp hỗ trợ, tệp rỗng, tệp hỏng, sai định dạng và quá giới hạn hiển thị → Từ chối đúng tệp lỗi, không làm mất tệp tốt.
- [ ] **TAI-02** · Chọn một lô đủ lớn để có tệp chờ và tệp đang tải → Mỗi tệp thể hiện tiến độ hoặc trạng thái, vẫn thao tác được với mục khác.
- [ ] **TAI-03** · Hủy một tệp đang chờ rồi một tệp đang truyền → Các tệp khác tiếp tục, tệp hủy không tự xuất hiện lại khi phản hồi về muộn.
- [ ] **TAI-04** · Thử hủy sát lúc hoàn thành → Khi đã bước vào ghi nhận cuối, không báo hủy thành công giả. Tải lại để đối chiếu kết quả thực tế.
- [ ] **TAI-05** · [L] Ngắt mạng giữa lô rồi bật lại, thử lại mục lỗi → Không gửi lại các mục đã thành công hoặc tạo bản ghi trùng.
- [ ] **TAI-06** · [L] Đóng hộp thoại, chuyển trang hoặc tải lại khi đang tải → Không gắn tệp vào sai bản nháp, lịch, cuộc trò chuyện hay studio.
- [ ] **TAI-07** · Thử bấm lưu, gửi hoặc công bố khi tệp bắt buộc còn chờ → Không công bố bộ chưa sẵn sàng hoặc tạo tin thiếu tệp.
- [ ] **TAI-08** · Mở URL nội bộ bằng X rồi quay lại tài khoản được phép → Người ngoài không lấy được ảnh riêng qua ứng dụng, người có quyền có thể tải lại liên kết hợp lệ. Kiểm tra quyền Drive riêng.
- [ ] **TAI-09** · Lặp phép thử trên ảnh tham khảo lúc tạo lịch và sửa brief → Ảnh bị bỏ không vào bản lưu.
- [ ] **TAI-10** · Lặp trên ảnh tin nhắn và ảnh trong trình tạo portfolio → Không còn tin hoặc ảnh ma, nháp khác không bị mất.
- [ ] **TAI-11** · Lặp trên ảnh xem trước và ảnh chỉnh sửa thay thế → Không thay nhầm bản gốc, không gửi một vòng thiếu ảnh ngoài ý muốn.
- [ ] **TAI-12** · Lặp trên tệp bàn giao, kể cả tệp lớn khi môi trường hỗ trợ → Có tiến độ, thử lại hoặc tiếp tục phù hợp, không xuất hiện hai bản giao cho một lần tải.

## ANH

**Gửi ảnh xem trước, chọn ảnh và phản hồi**

BKG-09. Dùng gói chọn tối đa 3 ảnh, từ 6 ảnh xem trước và ít nhất một vòng chỉnh. Để riêng một lịch cho nhánh duyệt ngay.

- [ ] **ANH-01** · P mở Ảnh và retouch từ đúng dự án hoặc lịch, K mở cùng lúc → Khi chưa công bố, K thấy trạng thái chờ và không mở được ảnh nháp.
  - Trên lịch phụ có gói chọn ảnh retouch, kiểm tra thanh tiến độ ở bước chọn ảnh. Chọn Bỏ qua retouch, hủy xác nhận rồi mở lại và xác nhận giữ nguyên ảnh. K và P đều thấy chuyển sang bàn giao. Không phải chọn ảnh hoặc duyệt lần nữa.
  - Kiểm tra gói in, album và vòng duyệt ảnh chỉnh sửa không có nút bỏ qua retouch.
- [ ] **ANH-02** · Thử gửi khi chưa có ảnh hoặc nguồn hợp lệ → Không chuyển sang chờ khách chọn.
- [ ] **ANH-03** · P tải nhiều ảnh gồm ảnh tương tự, ảnh độc lập và ảnh dọc/ngang → Đúng tổng số, xem được từng ảnh, không lẫn ảnh lịch khác.
- [ ] **ANH-04** · P xóa một ảnh nháp, hủy rồi xác nhận, thêm lại ảnh khác → Đúng số lượng và nội dung trước khi gửi.
- [ ] **ANH-05** · [F] Chạy nhóm ảnh tự động, thử bộ có ảnh giống nhau và bộ không có nhóm → Có trạng thái đang xử lý, sẵn sàng, không có nhóm hoặc lỗi kèm cách thử lại.
- [ ] **ANH-06** · P chọn ảnh để gộp nhóm, tách và khôi phục nhóm tự động khi có → Kết quả lưu đúng, không thay đổi tệp gốc.
- [ ] **ANH-07** · P gửi bộ xem trước, thử bấm hai lần → K thấy đúng vòng đã công bố, P không tùy ý sửa nội dung đã gửi.
- [ ] **ANH-08** · K mở bộ ảnh, lọc theo nhóm, so sánh hai ảnh gần giống, phóng lớn rồi quay lại → Đúng ảnh và nhóm, không mất lựa chọn.
- [ ] **ANH-09** · K thử dùng nút xem lớn và bấm vùng chọn ảnh → Xem lớn không vô tình chọn, dấu chọn và bộ đếm cập nhật đồng thời.
- [ ] **ANH-10** · K thử tiếp tục khi chọn 0 ảnh, sau đó chọn 1, 2, 3 và thử ảnh thứ 4 → Không gửi 0 hoặc vượt hạn mức, không bắt chọn đủ 3.
- [ ] **ANH-11** · K bỏ một ảnh và chọn ảnh khác, thử ảnh nằm ở trang tiếp theo nếu có → Đúng danh sách, số còn lại và thanh tiến độ.
- [ ] **ANH-12** · K tải lại hoặc đổi tab khi còn nháp chọn ảnh → Khôi phục đúng lịch và vòng, không mang nháp sang lịch khác.
- [ ] **ANH-13** · K sang bước đánh dấu, ghi chú chung từng ảnh, ghim tại hai vị trí, sửa và xóa một ghim → Vị trí khớp ảnh cả khi đổi kích thước màn hình.
- [ ] **ANH-14** · Thử ghim trống, ghi chú từng ảnh trên 1.000 ký tự và phản hồi cả bộ trên 2.000 ký tự → Chặn gửi, chỉ ra mục cần sửa và giữ nội dung còn lại.
- [ ] **ANH-15** · Quay lại đổi lựa chọn sau khi đã ghi chú → Cảnh báo hoặc loại ghi chú của ảnh đã bỏ, không gắn nhầm vào ảnh khác.
- [ ] **ANH-16** · [L] Gửi lựa chọn khi mạng lỗi, thử lại rồi tải lại hai bên → Có biên nhận, chỉ ghi nhận một lần, P thấy đúng ảnh và phản hồi đã gửi.
- [ ] **ANH-17** · P lọc chỉ ảnh đã chọn → Số ảnh, tên, ghim và ghi chú khớp phía K, không thể tự phê duyệt thay khách.
- [ ] **ANH-18** · Trên lịch phụ, K xác nhận ngay danh sách nếu gói cho phép → Bên cung cấp chuyển sang chuẩn bị bàn giao, không bị ép yêu cầu sửa.
- [ ] **ANH-19** · Trên lịch chính, K yêu cầu chỉnh khi còn lượt → Đúng trạng thái chờ bên cung cấp, không gửi thêm yêu cầu trùng.
- [ ] **ANH-20** · P thay từng ảnh được chọn bằng bản chỉnh, thử một tệp lỗi rồi tải lại → Giữ quan hệ với ảnh gốc, không thay nhầm ảnh khác.
- [ ] **ANH-21** · P lưu vòng mới nhưng chưa công bố → K vẫn thấy vòng đã gửi gần nhất, không thấy bản chỉnh chưa công bố.
- [ ] **ANH-22** · P gửi vòng mới, K xem lại ảnh và ghi chú các vòng trước → Số vòng tăng đúng, giữ lịch sử, không bắt chọn lại ảnh gốc trái điều khoản.
- [ ] **ANH-23** · K thử yêu cầu thêm khi đã hết lượt → Không tạo vòng vượt hợp đồng, vẫn có đường duyệt kết quả hợp lệ.
- [ ] **ANH-24** · K duyệt bản cuối, P và K tải lại → Chuyển sang chuẩn bị giao, không tự coi là đã giao hoặc đã hoàn tất.

## BIEN

**Các loại gói và Google Drive**

Dùng lịch khác cho mỗi nhánh. Phân biệt lưu liên kết để xem ngoài ứng dụng với nhập tệp vào FrameRoom.

- [ ] **BIEN-01** · Gói không chỉnh ảnh hoặc hạn mức 0 → Khách xem và duyệt hoặc phản hồi theo điều khoản, không bắt chọn ảnh.
- [ ] **BIEN-02** · Gói album → Xem bản dàn trang, gửi phản hồi toàn bộ và duyệt vòng, không yêu cầu danh sách ảnh retouch thông thường.
- [ ] **BIEN-03** · Gói in có chọn ảnh → K gửi danh sách rồi yêu cầu dàn trang, P gửi bản dàn trang, K duyệt trước bàn giao.
- [ ] **BIEN-04** · Gói không có lượt chỉnh bổ sung → Không mời người dùng yêu cầu vòng ngoài quyền lợi. Kiểm tra riêng bước dàn trang bắt buộc của gói in.
- [ ] **BIEN-05** · [T] Lịch cũ chưa có chế độ chọn ảnh mới → Mở được tiến độ và thực hiện bước tiếp theo mà hệ thống cho phép, không kẹt ở màn hình không áp dụng.
- [ ] **BIEN-06** · [D] P thử URL sai, URL tệp tại trường yêu cầu thư mục rồi URL thư mục Drive hợp lệ → Chỉ chấp nhận đúng loại liên kết, có hướng dẫn chia sẻ.
- [ ] **BIEN-07** · [D] Lưu liên kết mà không nhập ảnh, đổi nhãn, sửa và gỡ nguồn nháp → K chỉ thấy nguồn đã công bố, mở đúng thư mục được chia sẻ.
- [ ] **BIEN-08** · [D] K chọn qua tên tệp trong thư mục liên kết, thử tên trùng rồi kết hợp ảnh nội bộ → Có kiểm tra trùng, tổng số chọn tính cả hai nguồn, P nhận đúng tên.
- [ ] **BIEN-09** · [D] Thử thư mục chưa cấp quyền và thư mục trống → Không báo đã nhập thành công giả, không hiển thị dữ liệu riêng.
- [ ] **BIEN-10** · [D] Khi có cấu hình nhập Drive, liệt kê và nhập ảnh vào FrameRoom → Ảnh nhập có thể xem, nhóm, chọn và đánh dấu như ảnh tải lên.
- [ ] **BIEN-11** · [D] Khi thiếu cấu hình nhập, thử lưu đường dẫn → Vẫn có luồng liên kết được hỗ trợ, không hứa hẹn nhóm hay ghim trực tiếp lên tệp chưa nhập.
- [ ] **BIEN-12** · [D] Thử thay ảnh bằng nguồn Drive khi có tùy chọn, gặp lỗi rồi thử lại → Đúng ảnh, đúng vòng, bản đã duyệt trước đó không bị ghi đè.

## GIAO

**Bàn giao, hoàn tất và đánh giá**

Dùng DA-P cho xác nhận thủ công, DA-S cho bàn giao studio. Để riêng lịch đã giao D1 và D2 cho mục quản trị, chưa xác nhận hoàn tất hai lịch này.

- [ ] **GIAO-01** · P thử giao khi thiếu tệp, ảnh còn tải hoặc chưa đủ phê duyệt → Không chuyển đã giao. Chuẩn bị tệp trước không đồng nghĩa gửi cho K.
- [ ] **GIAO-02** · P tải ảnh hoàn thiện cho từng ảnh gốc được chọn, thử thiếu một ảnh bắt buộc → Không giao sai bộ, có thể bổ sung đúng vị trí.
- [ ] **GIAO-03** · Thử giao qua tệp ảnh, tệp ZIP và định dạng không hỗ trợ theo từng trường → Chỉ nhận định dạng được phép, giữ đúng tên và số lượng.
  - Chọn cùng lúc một ZIP và hai ảnh JPEG. Kiểm tra cả ba tệp khi bàn giao. Sau khi hoàn tất, thử xin quyền sử dụng từng ảnh JPEG. ZIP không xuất hiện trong danh sách xin quyền.
- [ ] **GIAO-04** · [D] Thêm đường dẫn tệp hoặc thư mục Drive bàn giao, chỉnh nhãn và thử liên kết sai → Mở đúng đích, không tính đường dẫn sai là tệp giao.
- [ ] **GIAO-05** · P thử xóa hoặc thay một tệp khi còn ở bản chuẩn bị → Tệp không còn dùng không được gửi, bản xem trước đã duyệt vẫn còn.
- [ ] **GIAO-06** · P xác nhận bàn giao một lần và tải lại hai bên → Trạng thái đã giao, không gửi trùng, có thời điểm và hạn hoàn tất. P thấy thông báo chỉ khách đặt lịch được xác nhận, không có nút xác nhận thay khách.
- [ ] **GIAO-07** · K mở từng ảnh, tải tệp, thử tải ZIP tổng hợp khi có → Tệp mở được, đúng ảnh và tên, không gộp nhầm liên kết ngoài hoặc lịch khác.
- [ ] **GIAO-08** · [L] Tải tệp bị gián đoạn hoặc liên kết tạm hết hạn → Báo lỗi hoặc làm mới liên kết, có thể tải lại bằng tài khoản được phép.
- [ ] **GIAO-09** · X hoặc thợ không có quyền mở liên kết nội bộ đến lịch và danh sách bàn giao → Không đọc được tệp riêng hoặc metadata nhạy cảm.
- [ ] **GIAO-10** · K thử xác nhận trước bàn giao → Chưa có nút. Sau bàn giao, K mở lịch, chọn “Xem ảnh để hoàn tất” → Tab Bàn giao có nút “Xác nhận hoàn thành” ngay dưới tiến độ. Kiểm tra nút trong mục ảnh của dự án, xem tệp rồi xác nhận một lần → Lịch hoàn tất, tải lại không còn nút.
- [ ] **GIAO-11** · K thử đánh giá trước hoàn tất, sau đó chọn sao, thay số sao và gửi nhận xét → Chỉ đánh giá lịch đủ điều kiện, kết quả đúng nhà cung cấp, không tạo hai đánh giá.
- [ ] **GIAO-12** · Kiểm tra hiển thị đánh giá từ trang công khai và vai trò quản trị → Chỉ nội dung được phép hiển thị, trạng thái kiểm duyệt phản ánh đúng.

## MAU

**Xin quyền dùng ảnh và lưu trữ dự án**

PRJ-06. Dùng lịch đã hoàn tất với ít nhất 3 ảnh bàn giao riêng lẻ đủ điều kiện. Tránh dùng lịch chỉ có ZIP hoặc URL ngoài.

- [ ] **MAU-01** · P mở mục xin quyền sử dụng ảnh từ phần tác phẩm, tìm lịch hoàn tất theo dự án hoặc khách → Chỉ thấy lịch và ảnh đủ điều kiện của mình.
- [ ] **MAU-02** · P chọn ba ảnh rồi kiểm tra trước khi gửi, thử quay lại và bỏ chọn → Chỉ gửi yêu cầu cho ảnh đã xác nhận, chưa công khai ảnh nào.
- [ ] **MAU-03** · K mở yêu cầu, đồng ý ảnh thứ nhất, từ chối ảnh thứ hai, để ảnh thứ ba chờ → Cả hai phía thấy đúng trạng thái trên từng ảnh.
- [ ] **MAU-04** · P thử chọn lại ảnh đã có quyết định hoặc đang chờ → Không tạo yêu cầu lặp hay ghi đè sự đồng ý cũ.
- [ ] **MAU-05** · P sao chép ảnh được phép vào bản nháp mới và thử chọn bộ nháp sẵn có → Chỉ ảnh được duyệt có thể sao chép, không tự đăng bộ ảnh.
- [ ] **MAU-06** · Thử sao chép hàng loạt, mở lại lịch sử và vào bộ nháp đích → Không nhân đôi ảnh đã sao chép ngoài ý muốn, ảnh riêng gốc vẫn còn.
- [ ] **MAU-07** · Dùng X kiểm tra trước và sau khi P chủ động đăng → Chỉ thấy bản đã xuất bản, không thấy ảnh từ chối, ảnh chờ hoặc lịch gốc.
- [ ] **MAU-08** · K mở dự án đang có việc chưa xong, thử Lưu trữ → Không vượt điều kiện hoàn tất hoặc thay đổi hợp đồng đang hoạt động.
- [ ] **MAU-09** · K mở dự án hoàn tất → Không có nút “Lưu trữ dự án” ở danh sách, đầu trang, tab thông tin hay tab ảnh. Vào “Cài đặt dự án”, chọn “Lưu trữ dự án”, thử hủy rồi xác nhận → Dự án chuyển sang “Đã lưu trữ”, giữ nguyên lịch, tin nhắn và ảnh bàn giao.
- [ ] **MAU-10** · Mở dự án lưu trữ, tải ảnh đã giao rồi khôi phục → Trở lại danh sách hoạt động, không sinh bản sao hoặc đặt lại tiến độ.
- [ ] **MAU-11** · Lặp lại từ không gian studio với dự án có quyền quản lý, thử bằng thành viên thường → Đúng không gian, chỉ người có quyền được lưu trữ và khôi phục.

## TB

**Thông báo và liên kết đích**

NOTIF-01. Theo dõi ngay khi chạy các luồng khác. Chuẩn bị trên 10 thông báo, một mục trên 90 ký tự, một mục có hạn và một mục không có hạn.

- [ ] **TB-01** · Mở chuông khi danh sách trống, khi có tin mới và khi đã đọc hết → Số chưa đọc hợp lý, có thông báo trạng thái rỗng.
- [ ] **TB-02** · Mở chuông trên điện thoại và máy tính rồi đóng bằng Esc hoặc bấm ra ngoài → Không tràn màn hình, không che mất nút điều hướng.
- [ ] **TB-03** · Mở `/notifications`, chuyển Tất cả và Chưa đọc → Đúng tập dữ liệu, trạng thái chọn và số trên chuông đồng bộ.
- [ ] **TB-04** · Đọc một thông báo có hạn và một thông báo không có hạn → Hạn có nhãn riêng, phân biệt với thời gian nhận, không có ngày giả.
- [ ] **TB-05** · Thử nội dung dài, emoji, chuỗi không dấu cách và Xem thêm/Thu gọn → Không làm tràn trang, chỉ mục đang chọn mở rộng.
- [ ] **TB-06** · Mở từng liên kết mời vào dự án, studio, lịch mới, yêu cầu sửa brief, ảnh sẵn sàng, phản hồi và bàn giao khi có → Đúng đối tượng, đúng tab và vai trò.
  - K mời P vào dự án. P mở chuông và trang Thông báo → Thấy người mời, tên dự án và số chưa đọc. Trang Dự án của bạn chỉ hiện số đang chờ ở tab Lời mời, không hiện lời mời phía trên tiêu đề.
  - P bấm thông báo → Mở đúng lời mời trong tab Lời mời. Đánh dấu đã đọc không đồng nghĩa tham gia. Kiểm tra lần lượt thao tác thu hồi, mời lại, từ chối và tham gia → Chỉ lời mời còn chờ mới có trong chuông và tab này.
- [ ] **TB-07** · Mở một thông báo chưa đọc rồi tải lại → Chỉ mục vừa đọc đổi trạng thái, các mục khác giữ nguyên.
- [ ] **TB-08** · Chuyển trang sau và trước với hơn 10 mục, chọn đánh dấu tất cả đã đọc rồi kiểm tra trang khác → Không bỏ sót trang nào, số chưa đọc về 0.
- [ ] **TB-09** · [L] Ngắt mạng khi đánh dấu đã đọc rồi kết nối lại → Có lỗi và đồng bộ lại đúng trạng thái, không mất thông báo.
- [ ] **TB-10** · Mở thông báo cũ về nội dung đã xóa hoặc quyền đã bị thu hồi → Không lộ dữ liệu, có cách quay về danh sách.

## KD

**Báo cáo nội dung và kiểm duyệt**

ADM-01. Dùng bộ ảnh và đánh giá thử riêng. V là quản trị viên chỉ xem, A là quản trị viên toàn quyền.

- [ ] **KD-01** · K lần lượt báo cáo bộ ảnh, ảnh riêng và đánh giá qua thao tác tương ứng → Chọn đúng loại, lý do, mô tả. Mỗi lần gửi thành công tạo đúng báo cáo.
- [ ] **KD-02** · V và A mở `/admin` → Danh sách và số liệu đúng phạm vi tối đa 100 báo cáo gần nhất. Mục cần xác minh vẫn có thể thuộc nhóm đang mở.
- [ ] **KD-03** · Lọc theo trạng thái, loại nội dung, lý do và tìm bằng mã hoặc lý do → Điều kiện kết hợp đúng, trường hợp không có kết quả có thông báo. Đặt lại khôi phục danh sách.
- [ ] **KD-04** · Mở từng loại báo cáo → Đối chiếu mã đầy đủ, nội dung bị báo cáo, thời gian, lý do, ghi chú và lịch sử quyết định.
- [ ] **KD-05** · Mở ảnh lớn từ chi tiết, thử ảnh ngang, ảnh dọc và nội dung đã bị gỡ → Ảnh không cắt, không thay bằng nội dung khác, không cho ẩn đối tượng không còn tồn tại.
- [ ] **KD-06** · V mở chi tiết → Đọc được lịch sử, không thể ẩn, bác bỏ hoặc chuyển xác minh.
- [ ] **KD-07** · A thử lý do trống hoặc toàn khoảng trắng, thử hủy xác nhận ẩn → Không thay đổi hàng đợi hoặc nội dung.
- [ ] **KD-08** · A ghi lý do và chuyển một báo cáo sang chờ xác minh → Còn trong danh sách cần xử lý, có lịch sử, không tự ẩn nội dung.
- [ ] **KD-09** · A bác bỏ một báo cáo khác → Cập nhật trạng thái và lịch sử, nội dung hợp lệ vẫn công khai.
- [ ] **KD-10** · A xác nhận ẩn một bộ thử hoặc ảnh thử → Khách không thấy nội dung bị ẩn qua lưới và liên kết trực tiếp, ảnh khác không bị ảnh hưởng.
- [ ] **KD-11** · [L] Mô phỏng lỗi lúc quyết định rồi thử lại → Giữ lý do, không ghi quyết định hai lần.
- [ ] **KD-12** · Hai quản trị viên mở cùng báo cáo, một người xử lý trước → Không cho quyết định cũ ghi đè kết quả mới.
- [ ] **KD-13** · A ẩn đánh giá thử, K sửa và gửi lại khi được phép → Mục chờ xét lại có nhận xét mới và lịch sử trước đó.
- [ ] **KD-14** · A thử khôi phục và giữ ẩn trên hai mẫu khác nhau → Bắt buộc lý do, kết quả hiển thị công khai đúng quyết định.
- [ ] **KD-15** · Đóng chi tiết trên điện thoại và máy tính → Trở về đúng vị trí danh sách, bộ lọc và tiêu điểm được giữ hợp lý.

## TC

**Tranh chấp và thời hạn hoàn tất**

ADM-02. Dùng D1, D2, D3 đã bàn giao và chưa hoàn tất. Dùng dữ liệu sát hạn trên môi trường thử thay vì chờ bảy ngày.

- [ ] **TC-01** · Mở lịch vừa giao ở cả hai phía → Hạn tự hoàn tất ban đầu bằng thời điểm bàn giao cộng 168 giờ, hiển thị đúng múi giờ.
- [ ] **TC-02** · V mở `/admin/booking-completions`, xem danh sách, phân trang và lịch sử → Xem được thông tin cho phép, không có thao tác tạm dừng hoặc tiếp tục.
- [ ] **TC-03** · A thử tạm dừng D1 bằng lý do trống rồi hủy → Chưa thay đổi thời hạn hay lịch sử.
- [ ] **TC-04** · A nhập lý do và tạm dừng D1 → Đúng lịch chuyển sang tạm dừng, lưu thời gian còn lại, có lịch sử và trạng thái tương ứng ở phía khách.
- [ ] **TC-05** · [T] Qua hạn cũ khi D1 đang tạm dừng, tải lại → Không tự hoàn tất, thời gian còn lại không tiếp tục giảm.
- [ ] **TC-06** · A tiếp tục D1 với lý do hợp lệ → Hạn mới bằng lúc tiếp tục cộng thời gian đã giữ, không đặt lại đủ 168 giờ.
- [ ] **TC-07** · Hai tab quản trị cùng mở D1, thử gửi quyết định từ tab cũ → Không tạm dừng hoặc khôi phục lặp, lịch sử không có quyết định sai.
- [ ] **TC-08** · A tạm dừng D2, K chủ động xác nhận hoàn tất → K vẫn hoàn tất được, quản trị không thể tiếp tục đồng hồ của lịch đã xong.
- [ ] **TC-09** · [T] D3 không tạm dừng, đã quá hạn và tác vụ tự động đã chạy → Máy chủ chuyển hoàn tất đúng một lần. Nếu tác vụ chưa chạy, ghi CHẶN và thời điểm kiểm tra.
- [ ] **TC-10** · Kiểm tra quản trị viên không có nút tự xác nhận thay khách, lịch chưa bàn giao không bị xử lý như lịch đủ điều kiện → Đúng phạm vi can thiệp và vai trò.

## QT

**Quyền quản trị và cách ly dữ liệu**

Dùng tài khoản thử độc lập, không thay quyền tài khoản vận hành. Thực hiện sau kiểm duyệt và tranh chấp.

- [ ] **QT-01** · K, P và Q mở trực tiếp `/admin`, `/admin/accounts` và `/admin/booking-completions` → Không xem được dữ liệu quản trị chỉ nhờ biết URL.
- [ ] **QT-02** · V mở thẳng `/admin/accounts` → Không có quyền truy cập trang phân quyền.
- [ ] **QT-03** · A tìm một tài khoản thử đủ điều kiện, mở hộp cấp quyền rồi hủy → Chưa thay đổi vai trò.
- [ ] **QT-04** · A cấp quyền chỉ xem cho tài khoản thử rồi đăng nhập lại tài khoản đó → Chỉ vào được các màn hình đọc, không thao tác quản lý.
- [ ] **QT-05** · A thay thành toàn quyền, thử đăng nhập lại rồi thu hồi → Quyền mới đúng sau đồng bộ, tài khoản bị thu hồi không tiếp tục truy cập trang quản trị.
- [ ] **QT-06** · A mở hàng của chính mình → Không tự sửa hoặc thu hồi quyền của mình qua màn hình này.
- [ ] **QT-07** · Đăng nhập bằng tài khoản quản trị với liên kết trả về trang khách và tải lại → Vào đúng không gian quản trị, không dùng nhầm phiên khách.
- [ ] **QT-08** · Dùng X mở các URL đã lưu của dự án, phòng chat, ảnh riêng, lịch, studio và nháp → Không lộ tên, tệp, tin, giá hoặc thao tác không được cấp quyền.
- [ ] **QT-09** · Rời nhóm hoặc bị thu hồi quyền khi đang mở trang, sau đó thử tải lại và thực hiện hành động → Không tiếp tục đọc hoặc ghi dữ liệu riêng bằng quyền cũ.

## UI

**Hiển thị, khả năng sử dụng và khôi phục**

Áp dụng cho 16 màn hình ở bảng bên dưới. Chọn các trạng thái có thể tạo được trên môi trường đang dùng.

- [ ] **UI-01** · Mở trang ở 375 × 812 và 1366 × 900, đổi sáng/tối, thử thêm 320, 768 và 1280 px → Không cuộn ngang toàn trang, không mất nhãn hoặc nút chính.
- [ ] **UI-02** · Đổi Việt/Anh ngay giữa thao tác → Không mất bản nhập, không lẫn mã trạng thái, đơn vị, tiền, chuỗi dịch hoặc ngày không hợp lệ.
- [ ] **UI-03** · Kiểm tra nội dung rất dài, tên trùng, thiếu avatar, thiếu ảnh bìa, nhiều thẻ và ảnh lỗi → Văn bản xuống dòng hợp lý, có nội dung thay thế phù hợp.
- [ ] **UI-04** · Thử khi chưa có dữ liệu, đang tải, có dữ liệu và lỗi → Không báo rỗng trước khi tải xong, có cách thử lại hoặc tiếp tục.
- [ ] **UI-05** · Dùng Tab, Shift+Tab, Enter, Space và Esc → Nhìn thấy tiêu điểm, thứ tự hợp lý, đóng hộp con không đóng nhầm hộp cha.
- [ ] **UI-06** · Bật bàn phím điện thoại, xoay ngang và dọc, phóng trang lên 200% → Không kẹt cuộn, vẫn tới được trường lỗi, nút lưu, nút đóng và nút gửi.
- [ ] **UI-07** · Thử vùng chạm cạnh nút xóa, chọn, xem lớn và menu → Không kích hoạt hành động lân cận, không có thao tác chỉ dùng được bằng rê chuột.
- [ ] **UI-08** · Kiểm tra chữ phụ, liên kết, trạng thái vô hiệu hóa, cảnh báo và ảnh đang chọn ở cả hai chủ đề → Đọc được và không chỉ dựa vào màu sắc.
- [ ] **UI-09** · [L] Bật mạng chậm, nhấn hai lần vào gửi, duyệt, xác nhận và lưu trên dữ liệu thử → Chỉ một thay đổi hợp lệ, có trạng thái chờ và xử lý lỗi.
- [ ] **UI-10** · [L] Mở đường dẫn sâu khi dịch vụ tạm lỗi rồi phục hồi và thử lại → Không chuyển nhầm về trang chủ, không mắc vòng đăng nhập hoặc mất ngữ cảnh.
- [ ] **UI-11** · Kiểm tra F5, mở tab mới, Quay lại/Tiến tới trên các màn hình chính → Đúng đường dẫn, vai trò, lựa chọn, trạng thái đã lưu và vị trí cuộn khi quay lại.

## Ma trận giao diện

Ghi ✓, mã lỗi hoặc CHẶN vào từng ô. Dùng cùng dữ liệu ở bốn cột để đối chiếu. Trên điện thoại thật, thử thêm bàn phím ảo và cử chỉ vuốt. Ảnh đối chiếu đã tạo ở lượt thiết kế nằm trong `.artifacts/visual/index.html` trên máy làm việc.

| Màn hình            | Điểm cần nhìn                                                                  | 1366 sáng | 1366 tối | 375 sáng | 375 tối |
| ------------------- | ------------------------------------------------------------------------------ | --------- | -------- | -------- | ------- |
| Bài đăng            | Ngày đăng, mô tả, thẻ, số ảnh và lưới                                          |           |          |          |         |
| Trình xem ảnh       | Tỷ lệ 72/28 trên máy tính, thông tin dưới ảnh trên điện thoại, menu và thu nhỏ |           |          |          |         |
| Tạo bộ ảnh          | Bìa, chỉnh từng ảnh, lỗi tải, nút lưu và đăng                                  |           |          |          |         |
| Tin nhắn            | Tên liên hệ, thẻ gói, nội dung dài, ô soạn                                     |           |          |          |         |
| Tạo lịch            | Giờ bắt đầu và kết thúc, UTC+7, tổng tiền, hộp chốt đội ngũ                    |           |          |          |         |
| Chi tiết cá nhân    | Trạng thái, giá, người chụp, thao tác khách                                    |           |          |          |         |
| Chi tiết studio     | Danh tính studio, thợ, tài nguyên và thao tác quản lý                          |           |          |          |         |
| Tiến độ             | Mốc hiện tại, bên cần thao tác, vòng và hạn                                    |           |          |          |         |
| Sửa brief           | Trường nhập, cuộn, nút lưu và bàn phím                                         |           |          |          |         |
| So sánh brief       | Giá trị cũ và mới, đoạn dài, ảnh thêm hoặc bỏ                                  |           |          |          |         |
| Lịch sử brief       | Phiên bản, người tạo, ngày giờ, lý do và nội dung mở rộng                      |           |          |          |         |
| Duyệt ảnh           | Lưới, nút chọn và phóng lớn, số còn lại, ghim                                  |           |          |          |         |
| Đầu trang dự án     | Tên dài, vai trò, trạng thái, nút trao đổi và các tab                          |           |          |          |         |
| Hàng đợi kiểm duyệt | Thống kê, bộ lọc, mã, trạng thái và nút mở                                     |           |          |          |         |
| Chi tiết báo cáo    | Vùng ảnh, lý do, thao tác, lịch sử và nút đóng                                 |           |          |          |         |
| Thông báo           | Chuông, nội dung dài, ngày nhận, hạn và dấu chưa đọc                           |           |          |          |         |

## Ghi lỗi và chốt lượt

Dùng một dòng cho mỗi lỗi hoặc điều kiện bị chặn. Sao chép thêm dòng khi cần. Gắn mã mục như `XEM-06` vào tên ảnh hoặc video. Che dữ liệu riêng trước khi chia sẻ.

| Mã lỗi | Mã mục và vai trò | Môi trường, thiết bị | Bước tái hiện, mã dữ liệu | Mong đợi và thực tế | Mức độ | Ảnh hoặc video | Thử lại |
| ------ | ----------------- | -------------------- | ------------------------- | ------------------- | ------ | -------------- | ------- |
| FR-001 |                   |                      |                           |                     |        |                |         |
| FR-002 |                   |                      |                           |                     |        |                |         |
| FR-003 |                   |                      |                           |                     |        |                |         |

- **Nghiêm trọng** — Lộ dữ liệu, sai quyền, mất ảnh, sai giá, đặt trùng hoặc duyệt nhầm lịch. Dừng thao tác có nguy cơ làm sai thêm dữ liệu và giữ bằng chứng.
- **Cao** — Không thể tiếp tục luồng chính, không gửi được brief, ảnh hoặc bàn giao.
- **Vừa** — Có cách đi vòng nhưng mất thao tác, khó nhận diện trạng thái hoặc phải tải lại.
- **Thấp** — Vấn đề trình bày, căn chỉnh hoặc ngôn ngữ không cản trở thao tác.

| Tổng mục | Đạt | Lỗi | Chặn | Không áp dụng | Chưa chạy | UI đã kiểm tra |
| -------- | --- | --- | ---- | ------------- | --------- | -------------- |
| 310      |     |     |      |               |           | /64            |

Trước khi kết thúc, đối chiếu tổng năm cột trạng thái với 310. Kiểm tra lại hai cột hành trình chính, ghi các mã chưa đạt và người xử lý. Bật lại mạng bình thường, thu hồi quyền tạm, gỡ chia sẻ Drive thử và dọn đúng dữ liệu thử được phép xóa sau khi đã giữ bằng chứng.

### Kiểm tra bổ sung khi trùng lịch và đổi ê-kíp

- [ ] P có lịch bận 09:00–11:00. K gửi yêu cầu trùng một phần hoặc nằm trong khoảng đó → Hiện thông báo trùng lịch, giữ nội dung để đổi giờ. Khoảng mới bắt đầu đúng 11:00 không bị coi là giao nhau.
- [ ] Quản lý studio mở phân công → Người bận hiện trạng thái cùng khoảng giờ, không chọn được. Người rảnh có thể được phân công.
- [ ] Khi đang mở phân công, người vừa chọn nhận lịch khác → Lưu bị chặn, danh sách được tải lại. Chọn người khác rồi lưu lại.
- [ ] Đổi ê-kíp → Phải nhập lý do, giữ lựa chọn phòng và thiết bị, chặn người bận. Sau đổi thành công, kiểm tra lịch của người mới và thông báo cho người cũ.
- [ ] Hai quản lý cùng chỉnh một buổi chụp → Phiên bản cũ bị từ chối, tải lại trước khi tiếp tục.

### Vị trí các thao tác cài đặt

- [ ] Danh sách dự án hiện tại và đã lưu trữ không hiện nút lưu trữ, khôi phục hoặc xóa ngay trên thẻ.
- [ ] Đầu trang và tab Thông tin dự án không hiện nút mời, gỡ thành viên, thu hồi lời mời, lưu trữ hoặc khôi phục.
- [ ] Mở Cài đặt dự án để quản lý thành viên, chọn gói, lưu trữ, khôi phục hoặc xóa theo quyền và trạng thái.
- [ ] Kiểm tra đồng thời dự án cá nhân và dự án trong studio trên điện thoại và desktop.
