# Luồng studio · đánh giá giao diện và kết quả điều chỉnh

Ngày 04/12/2026 · Nhánh `dev` · Dữ liệu mẫu trên localhost.

## Giao diện sau điều chỉnh

| Tình huống | Người dùng thao tác thế nào? | Đánh giá |
| --- | --- | --- |
| Minh vừa nhận khách riêng, vừa chụp cho studio, vừa quản lý hai studio | Vào **Studio** để chọn đúng nơi làm việc. Trên thẻ lịch chụp và trang booking có nhãn cá nhân hoặc tên studio. | Có thể nhận ra đơn vị nhận ca ngay cả khi hai nơi dùng cùng tên gói. |
| Manager chốt một buổi chụp | Chọn các PTG ngang hàng và phòng hoặc thiết bị trong cùng hộp **Xác nhận lịch**. Ca ngoại cảnh có thể bỏ trống tài nguyên. PTG và tài nguyên bận được đánh dấu. Trang booking hiện lại danh sách người và tài nguyên đã giữ. [Xem hộp xác nhận](studio-ui/sau-dieu-chinh/gan-ptg.png) | Đủ cho việc xếp ca. Mỗi người có một lịch dùng chung cho các ca cá nhân và studio. Phòng và thiết bị được giữ theo tài nguyên cụ thể của studio. |
| Hai PTG gửi ảnh bằng hai máy | Tải ảnh lên booking hoặc thêm nhiều thư mục Drive có tên riêng trong cùng vòng. Khách chọn preview trực tiếp và nhập tên ảnh theo từng thư mục. [Xem màn ảnh](studio-ui/sau-dieu-chinh/gui-anh-xem-truoc.png) | Gửi lại cùng dữ liệu file trong một booking và một vòng cho cùng một preview. Hai tên giống nhau từ hai nguồn tạo cảnh báo để khách đối chiếu, khách vẫn có thể chọn cả hai. |
| Cùng khách nhắn đến hai studio | Trong **Hộp thư studio**, chọn tên studio, mở khách và xem tên studio ở đầu hội thoại lẫn cạnh ô soạn. Chuyển qua studio khác rồi quay lại vẫn thấy nháp đúng cuộc trò chuyện. [Xem bộ lọc](studio-ui/sau-dieu-chinh/loc-hop-thu.png) | Phù hợp cho manager dùng một tài khoản trả lời khách của nhiều studio. |
| Tạo dự án riêng, mời người cùng làm hoặc tạo cho studio | Form tạo dự án cho phép chọn **Cá nhân** hoặc studio mình quản lý. Thẻ dự án khách thuê studio ghi riêng tên studio thực hiện. Dự án cá nhân có người được mời và dự án nội bộ studio có nhóm trao đổi trước booking. [Xem lựa chọn chủ dự án](studio-ui/sau-dieu-chinh/chu-du-an.png) | Chủ dự án và ê-kíp cung cấp dịch vụ có thể là hai bên khác nhau. Thành viên dự án có thể trao đổi trước khi có lịch chụp. |

**Hai giới hạn người dùng còn gặp.** Ảnh đính kèm trong chat chưa có nút đưa sang bộ ảnh cho khách chọn. Với dự án nội bộ độc lập, hiện có thành viên và nhóm chat. Các bước khách chọn ảnh, duyệt và nhận bàn giao vẫn cần một booking. Drive dùng liên kết thư mục và tên ảnh khách nhập. Ứng dụng chưa đối chiếu nội dung file trên Drive với ảnh đã upload.

**Kiểm chứng cục bộ.** Đã chạy toàn bộ 43 migration trên PostgreSQL cô lập. Đã thử hai booking khác PTG nhưng cùng giờ, cùng phòng. Booking thứ hai bị từ chối và giữ nguyên trạng thái chờ, sau đó xác nhận được khi bỏ phòng. Cũng đã thử cùng một PTG nhận ca cá nhân đè lên ca studio đã xác nhận và kiểm tra cập nhật lịch vẫn giữ phòng đã chọn. Đã thử thêm lại cùng thư mục qua biến thể URL, lưu cùng tên ảnh ở hai thư mục, gửi tin trong nhóm dự án và thu hồi quyền đọc sau khi gỡ thành viên. Các ảnh giao diện dùng dữ liệu mẫu. Chưa chạy hai phiên giao dịch đồng thời hoặc gửi file qua Supabase và Drive thật.

## Kế hoạch nghiệm thu và phần còn lại

1. **Trước khi phát hành**, áp dụng hai migration trên staging rồi dùng cùng một tài khoản làm PTG cá nhân, manager A/B và PTG của C. Tạo hai booking trùng tên ở A/B và nhắn cho cùng một khách. Kiểm tra tên studio trên lịch, người gửi trong chat, bản nháp và các lựa chọn chủ dự án. Studio C chỉ xuất hiện trong những thao tác dành cho thành viên.
2. **Kiểm tra tài nguyên bằng hai phiên đăng nhập**. Hai manager mở cùng giờ trống và lần lượt bấm xác nhận hai booking dùng chung một phòng. Kết quả đạt khi một booking giữ phòng, booking kia có thông báo xung đột và có thể chọn tài nguyên khác. Làm lại với cùng PTG nhận một ca riêng và một ca studio.
3. **Nghiệm thu giao ảnh với khách mẫu**. Hai PTG cùng thêm một file lên booking, sau đó thêm hai folder Drive chứa hai ảnh khác nhau cùng tên. Khách mở được cả hai folder bằng tài khoản của mình, hiểu cảnh báo trùng và PTG đọc lại được danh sách theo từng nguồn. Thử chọn ảnh cả trên điện thoại.
4. **Sau khi dùng thử**, nếu khách thường gửi ảnh cần chọn qua chat, ưu tiên thao tác **Thêm vào bộ ảnh xem trước** ngay trên ảnh đính kèm. Nếu studio thường tự sản xuất bộ ảnh không có khách đặt, thiết kế gallery độc lập cho dự án nội bộ và xác định ai duyệt ảnh trước khi nối sang bàn giao.

## Trước khi điều chỉnh

**Hai phần đang dùng ổn là chọn nhiều PTG ngang hàng và trả lời khách đúng danh nghĩa studio.** Chỗ đứt luồng rõ nhất là lúc xác nhận ca: manager chọn được người nhưng chưa chọn được phòng hoặc thiết bị. Hai điểm còn lại dễ gây nhầm là ảnh đến từ nhiều nguồn và dự án của khách thuê studio so với dự án do studio tự tạo.

## Từ tài khoản đến buổi chụp

| Luồng | Hiện người dùng thấy gì? | Đánh giá |
| --- | --- | --- |
| Một tài khoản tham gia nhiều studio | **Đã có.** Mục **Studio** liệt kê từng studio theo thẻ, kèm nhãn Quản lý hoặc Nhiếp ảnh gia. Trong lần kiểm tra, Minh quản lý Ban Mai và Mộc, là PTG ở Lam. Mỗi thẻ dẫn đúng không gian riêng. Manager có thể tạo hồ sơ PTG từ tab Thành viên và tiếp tục quản lý. | Cách vào theo studio phù hợp. Ở danh sách Lịch chụp chung, thẻ lại nổi bật tên gói, khách và giờ. Nên thêm tên studio hoặc nhãn Cá nhân để phân biệt hai ca có tên giống nhau. |
| Gán một hoặc nhiều PTG | **Đã có, UI phù hợp.** Từ booking đã được khách đồng ý brief, manager bấm **Xác nhận lịch**. Hộp thoại có giờ chụp và các ô chọn ngang hàng. Đã thử chọn An và Minh cùng lúc, còn Vy bị khóa với nhãn **Đã có lịch** và giờ trùng. Nút xác nhận gửi đủ cả hai người. [Ảnh màn hình](studio-ui/gan-ptg.png) | Giữ checkbox như hiện tại. Sau xác nhận nên thấy ngay “PTG tham gia: An, Minh” ở phần tóm tắt. Thứ tự tên chỉ phục vụ hiển thị. |
| PTG mở việc được giao | **Đã có.** Trong studio, PTG thấy lịch tháng **Lịch chụp được phân công**. Chọn ngày rồi mở ca. Chi tiết ca có thỏa thuận, trạng thái, giờ chụp, đường vào trao đổi khi có shoot room, sau đó có phần ảnh theo tiến độ. Từ dự án có booking cũng mở được **Ảnh & retouch**. | Giữ một booking dùng chung cho các PTG. Trên tiêu đề ca nên cho thấy studio và những ai cùng chụp để PTG vào từ lịch chung vẫn nhận ra việc. |
| Manager quản lý phòng, thiết bị | **Có danh mục và khóa giờ, thiếu bước dùng trong booking.** Trong **Studio → Phòng & thiết bị**, manager tạo phòng/thiết bị và bật hoặc tạm dừng. Muốn khóa một khoảng giờ, manager sang lịch ở **Tổng quan**. Form xác nhận booking hiện chỉ cho chọn PTG. [Ảnh màn hình](studio-ui/phong-thiet-bi.png) | Ưu tiên thêm mục **Phòng & thiết bị** tùy chọn ngay dưới ê-kíp, báo bận tại chỗ. Nút **Đang hoạt động** hiện vừa là trạng thái vừa là hành động, nên đặt tên hành động rõ hơn. |
| Chống trùng lịch | **Có theo người và tài nguyên đã giữ.** UI chỉ rõ PTG bận và có giờ cụ thể. Database dùng cùng định danh PTG cho ca cá nhân và ca studio. Tài nguyên có ràng buộc theo từng phòng/thiết bị. Hai phòng khác nhau cùng tên ở A và B vẫn là hai phòng. | Giữ cách hiển thị xung đột của PTG và áp dụng cho phòng/thiết bị. Khi xác nhận mà chưa chọn tài nguyên, hệ thống chưa biết phòng nào cần giữ. Ràng buộc ở đây được đối chiếu từ mã và migration. |
 
## Từ ảnh xem trước đến bàn giao

| Luồng | Hiện người dùng thấy gì? | Đánh giá |
| --- | --- | --- |
| PTG gửi ảnh từ thiết bị | **Đã có.** Ở **Ảnh xem trước**, nút **Tải bộ ảnh lên** nhận nhiều file, có tiến độ và thử lại phần lỗi. Khách xem ảnh, so sánh, chọn theo quota rồi đánh dấu chỗ cần sửa. Ca trình duyệt đã đi qua cả desktop và mobile. [Ảnh màn hình](studio-ui/gui-anh-xem-truoc.png) | Luồng upload và chọn ảnh hợp lý. Nút cuối đang ghi **Gửi**, nên đổi thành **Gửi ảnh xem trước** để PTG biết khách sắp nhận gì. |
| PTG gửi từ Drive hoặc nhiều người cùng gửi | **Có một phần.** Nút **Thêm thư mục Drive** nằm cạnh upload. Mỗi vòng lưu một thư mục. Khách mở Drive rồi nhập mỗi tên ảnh trên một dòng. Thêm thư mục thứ hai trong cùng vòng hiện là đổi link. Chat cũng gửi được ảnh đính kèm nhưng chưa có thao tác đưa ảnh đó vào bộ khách chọn. | Dùng được cho một folder. Khi hai PTG có hai folder, nên hiển thị từng nguồn kèm tên và giữ lựa chọn theo nguồn. Nếu chỉ hỗ trợ một folder, ghi rõ giới hạn ngay trong form. |
| Chống đếm ảnh hai lần | **Có khi đăng ký lại cùng đường dẫn upload.** Khi cùng file được tải mới ở hai lô, hoặc khách vừa chọn preview vừa nhập tên ảnh đó từ Drive, UI chưa có bước đối chiếu. Số đã chọn cộng cả hai nguồn. | Cảnh báo trùng và cho người dùng xác nhận trước khi chốt. Tên `IMG_0001` có thể do hai máy khác nhau tạo ra. Chức năng “ảnh gần giống” hữu ích để so sánh nhưng chưa xác định được ảnh nào thực sự trùng. |
| Giao file hoàn thiện | **Đã có theo booking.** Khi đủ điều kiện duyệt, phần **Bàn giao** cho PTG thêm file hoàn thiện và khách tải xuống. Bộ chọn hiện nhận từng file, có hỗ trợ ZIP. Link Drive ở phần preview chỉ phục vụ bước xem/chọn. | Cách tách preview và bản giao cuối phù hợp. Giữ hai tên hành động rõ ràng ở cả trang booking và trang dự án. |
 
## Hộp thư và dự án

| Luồng | Hiện người dùng thấy gì? | Đánh giá |
| --- | --- | --- |
| Chat cá nhân, đại diện studio và chat nhóm | **Đã có.** Tin nhắn có ba tab **Cá nhân**, **Hộp thư studio**, **Nhóm làm việc**. Cùng khách Linh xuất hiện hai dòng với phụ đề Ban Mai và Mộc. Khi chuyển qua lại, nhãn **Đang trả lời với tên…** đổi đúng studio và mỗi hội thoại giữ bản nháp riêng. Nhóm nội bộ mỗi studio và phòng chụp của booking có mục riêng. [Ảnh màn hình](studio-ui/inbox-hai-studio.png) | Hai studio đã phân biệt được. Khi hộp thư dài, nên thêm bộ lọc studio và đưa tên studio lên đầu khung chat cạnh tên khách. Giữ nhãn người gửi ngay trên ô soạn. |
| Dự án cá nhân và dự án nhiều người | **Có tạo dự án và thêm thành viên.** Thẻ hiện tên và ý tưởng. Chủ dự án thêm người, thành viên xem thông tin. Trong **Nhóm làm việc**, dự án chia sẻ chưa có booking dẫn về trang dự án. Phòng trao đổi buổi chụp xuất hiện sau xác nhận booking. | Đủ nếu mục tiêu là chia sẻ thông tin. Nếu “cùng làm” bao gồm chat với người được mời trước khi đặt lịch, bước đó còn thiếu. Ghi **Mở dự án** cho liên kết và **Mở trao đổi** khi đã có phòng. |
| Dự án khách thuê studio và dự án riêng của studio | **Có luồng khách thuê studio. Chưa có luồng tạo dự án thuộc studio.** Form **Tạo dự án** nhập tên và ý tưởng, dữ liệu gắn với tài khoản tạo. Manager A/B chưa có chỗ chọn dự án được tạo cho studio nào. | Nếu cần dự án nội bộ, bổ sung một lựa chọn **Cá nhân / Studio Ban Mai / Studio Mộc** lúc tạo, rồi hiện chủ sở hữu trên thẻ. Dự án khách thuê A vẫn hiện khách là chủ và A là đơn vị thực hiện. |

## Thứ tự ưu tiên của đợt chỉnh UI

1. **Trước hết, nối tài nguyên với bước xác nhận.** Một màn hình chốt giờ, danh sách PTG và phòng/thiết bị tùy chọn. Thử ca ngoại cảnh không cần phòng, ca trong studio cần phòng và hai ca tranh cùng một phòng. Sau khi chốt, manager và PTG đều đọc được cùng thông tin từ tóm tắt booking.
2. **Làm rõ ngữ cảnh trên các danh sách dùng chung.** Hiện Cá nhân hoặc tên studio trên thẻ lịch và thẻ dự án. Thêm bộ lọc studio trong inbox. Thử cùng khách đặt hai gói trùng tên ở A/B, mở hai cuộc chat và quay lại đúng bản nháp.
3. **Chỉnh luồng ảnh nhiều nguồn.** Đổi nhãn nút gửi preview, cho thấy nguồn nào đã thêm ở vòng hiện tại, nhận nhiều folder khi cần và báo lựa chọn có khả năng trùng trước khi chốt. Thử cả một ảnh qua hai nguồn lẫn hai ảnh khác nhau trùng tên.
4. **Bổ sung đúng phần dự án còn thiếu.** Ưu tiên chọn chủ sở hữu khi tạo dự án nội bộ. Nếu người được mời cần trao đổi trước booking, thêm phòng chat của dự án với một danh sách thành viên dùng chung.

## Phạm vi của lần rà soát ban đầu

Chín ca Playwright có sẵn về lịch studio, tài khoản manager kiêm PTG, inbox, dự án và chọn ảnh đã chạy đạt trên localhost. Kiểm tra bổ sung dùng giao diện tiếng Việt với cùng một tài khoản quản lý hai studio để xem màn gán nhiều người, tài nguyên, hai cuộc chat cùng khách và gallery. Ảnh minh họa lấy từ giao diện thực chạy với dữ liệu giả lập. Lần rà trước còn một ca mở chat nhanh từ dự án dừng vì fixture booking thiếu dữ liệu. Gửi/nhận qua mạng thực và hai giao dịch đặt lịch đồng thời trên PostgreSQL chưa được kiểm chứng trong lượt này.

Đối chiếu mã ở các điểm dễ nhầm: [xác nhận và gán người](../apps/api/src/services/bookings.ts), [giữ lịch ê-kíp và tài nguyên](../supabase/migrations/20261126000200_booking_teams.sql), [luồng chọn ảnh](../apps/api/src/services/collaboration.ts), [nguồn Drive mỗi vòng](../supabase/migrations/20261203001100_gallery_drive_sources.sql), [danh sách hộp thư](../apps/web/src/features/messaging/Inbox.tsx) và [chủ sở hữu khi tạo dự án](../apps/api/src/repositories/projects.ts).
