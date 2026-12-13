export type GuideTopic = 'support' | 'community' | 'privacy';

type Guide = {
  intro: string;
  sections: {
    title: string;
    paragraphs: string[];
    example?: string;
    action?: { label: string; to: string };
  }[];
};

const vi: Record<GuideTopic, Guide> = {
  support: {
    intro:
      'Từ lúc tìm người chụp đến khi nhận ảnh, bạn có thể quay lại đây mỗi khi chưa biết bước tiếp theo là gì.',
    sections: [
      {
        title: 'Đăng nhập và lấy lại mật khẩu',
        paragraphs: [
          'Nếu vừa đăng ký, hãy mở email xác nhận của FrameRoom trước khi đăng nhập. Chưa thấy thư? Kiểm tra mục thư rác và địa chỉ email bạn đã nhập.',
          'Nếu quên mật khẩu, nhập email đã đăng ký ở trang đặt lại mật khẩu. Mở liên kết trong thư mới nhất để tạo mật khẩu mới. Nếu liên kết đã hết hạn, bạn có thể yêu cầu gửi lại.',
        ],
        action: { label: 'Đặt lại mật khẩu', to: '/auth?mode=reset' },
      },
      {
        title: 'Tìm người chụp và hỏi lịch',
        paragraphs: [
          'Vào Khám phá, chọn khu vực và thể loại ảnh. Mở hồ sơ bạn thích để xem tác phẩm, giá gói chụp và đánh giá của khách trước.',
          'Nhấn Lịch trống cạnh nút Liên hệ để xem những giờ còn trống. Chọn giờ bạn thích để soạn tin nhắn, rồi kiểm tra nội dung trước khi gửi. Nếu lịch chưa được chia sẻ, hãy nhấn Liên hệ.',
        ],
        example:
          '“Mình muốn chụp kỷ yếu cho nhóm 6 người ở Đà Nẵng vào sáng thứ Bảy. Bên bạn còn trống từ 9 giờ đến 11 giờ không?”',
        action: { label: 'Tìm người chụp', to: '/explore' },
      },
      {
        title: 'Đặt và kiểm tra lịch chụp',
        paragraphs: [
          'Hỏi giờ qua tin nhắn chưa giữ chỗ cho bạn. Để gửi yêu cầu, mở mục Dịch vụ trên hồ sơ, chọn gói phù hợp rồi điền thời gian, địa điểm và những điều bạn muốn người chụp lưu ý.',
          'Vào Lịch chụp để xem phản hồi. Khi yêu cầu còn chờ xác nhận, hãy kiểm tra lại ngày giờ và tên gói. Nếu cần đổi giờ sau khi đã xác nhận, nhắn cho người chụp để cùng thống nhất.',
        ],
        action: { label: 'Mở lịch chụp', to: '/bookings' },
      },
      {
        title: 'Chọn ảnh và nhận tệp',
        paragraphs: [
          'Khi người chụp gửi ảnh xem trước, mở dự án gắn với lịch chụp và chọn mục Ảnh & retouch. Đánh dấu những tấm bạn muốn giữ, xem lại danh sách rồi gửi lựa chọn. Nếu có chỗ cần chỉnh, bạn có thể ghim ghi chú ngay trên ảnh.',
          'Nếu nhận được liên kết Google Drive, hãy sao chép đúng tên tệp, kể cả phần đuôi, mỗi tên một dòng. Khi nhận bộ ảnh hoàn chỉnh, tải về và kiểm tra đủ số lượng trước khi xác nhận hoàn tất.',
        ],
        action: { label: 'Mở dự án của bạn', to: '/projects' },
      },
      {
        title: 'Đăng bộ ảnh lên hồ sơ',
        paragraphs: [
          'Nếu là nhiếp ảnh gia hoặc quản lý studio, mở Tác phẩm trong khu vực tài khoản và tạo bộ ảnh mới. Kiểm tra chủ sở hữu, thể loại và ảnh bìa trước khi đăng.',
          'Nếu khách chưa nhìn thấy bộ ảnh, hãy kiểm tra xem ảnh đã tải lên xong chưa và bộ ảnh còn ở dạng nháp hay đang bị ẩn. Chỉ đăng những ảnh bạn đã được phép chia sẻ.',
        ],
        action: { label: 'Đọc quy tắc cộng đồng', to: '/community' },
      },
    ],
  },
  community: {
    intro:
      'Một buổi chụp thường có nhiều người góp sức. Hãy thống nhất cách làm việc và cách dùng ảnh để ai cũng biết mình đã đồng ý điều gì.',
    sections: [
      {
        title: 'Xin phép trước khi đăng ảnh',
        paragraphs: [
          'Chỉ đăng ảnh bạn chụp hoặc được phép sử dụng. Nếu có người khác trong ảnh, hãy hỏi trước khi đưa ảnh lên hồ sơ công khai, kể cả khi bạn đã giao ảnh cho họ.',
          'Nói rõ bạn định đăng tấm nào và ở đâu. Nếu khách chỉ đồng ý cho dùng một vài tấm, hãy tách riêng những ảnh đó trước khi tạo album.',
        ],
        example:
          '“Mình có thể đưa hai tấm chụp ở sân vườn lên hồ sơ FrameRoom được không? Những ảnh chụp trong nhà mình sẽ chỉ gửi riêng cho gia đình.”',
      },
      {
        title: 'Ghi nhận công sức của ê-kíp',
        paragraphs: [
          'Ghi đúng vai trò của người chụp, người mẫu, người trang điểm và những người cùng thực hiện. Hỏi họ muốn được ghi tên thế nào trước khi công khai.',
          'Khi đăng ảnh có dùng AI, chọn thông tin nguồn ảnh phù hợp. Nếu ảnh chỉ để minh họa ý tưởng, hãy nói rõ để khách biết họ có thể mong đợi gì từ gói chụp.',
        ],
      },
      {
        title: 'Góp ý cụ thể và tôn trọng nhau',
        paragraphs: [
          'Trao đổi trước về trang phục, cách tạo dáng và những góc chụp mỗi người thấy thoải mái. Khi ai đó muốn dừng hoặc đổi cách chụp, hãy lắng nghe và cùng tìm phương án khác.',
          'Lúc duyệt ảnh, hãy nói rõ bạn muốn điều chỉnh phần nào. Một lời nhắn về ánh sáng hoặc bố cục sẽ giúp người chỉnh ảnh dễ làm theo hơn một nhận xét về ngoại hình.',
        ],
        example:
          '“Mình thích biểu cảm ở tấm này. Bạn có thể giảm vùng sáng trên trán và giữ nguyên màu da được không?”',
      },
      {
        title: 'Báo cáo nội dung có vấn đề',
        paragraphs: [
          'Đăng nhập rồi mở đúng ảnh, bộ ảnh hoặc đánh giá cần kiểm tra. Chọn Báo cáo nội dung, chọn lý do gần nhất và mô tả ngắn gọn điều đã xảy ra.',
          'Nếu ảnh của bạn bị dùng lại, hãy cho biết đâu là tác phẩm gốc. Tránh đưa số điện thoại, địa chỉ nhà hay tin nhắn riêng của người khác vào phần mô tả.',
        ],
        action: { label: 'Tìm hiểu về quyền riêng tư', to: '/privacy' },
      },
    ],
  },
  privacy: {
    intro:
      'Ai có thể xem bộ ảnh của bạn? Những gì còn lưu trên máy sau khi đóng trang? Đây là những điểm cần kiểm tra trước khi chia sẻ ảnh hoặc dùng máy chung.',
    sections: [
      {
        title: 'Hồ sơ và bộ ảnh công khai',
        paragraphs: [
          'Khách truy cập có thể xem hồ sơ công khai của nhiếp ảnh gia và studio. Ảnh trong bộ ảnh đã đăng có thể xuất hiện trên hồ sơ, trong kết quả tìm kiếm và ở trang Khám phá.',
          'Đừng tải ảnh riêng tư lên mục Tác phẩm, kể cả khi bộ ảnh còn ở dạng nháp. Người có đường dẫn trực tiếp đến tệp vẫn có thể xem ảnh sau khi bạn ẩn bộ ảnh trên hồ sơ.',
          'Trước khi đăng, kiểm tra cả phông nền lẫn chú thích. Số nhà, thẻ tên hoặc giấy tờ đặt trên bàn có thể tiết lộ thông tin mà bạn không định chia sẻ.',
        ],
      },
      {
        title: 'Người xem dự án và ảnh bàn giao',
        paragraphs: [
          'Thành viên được thêm vào dự án có thể xem thông tin dự án. Quyền xem lịch chụp và tệp bàn giao còn tùy vào vai trò của người đó trong buổi chụp. Hãy kiểm tra tên tài khoản trước khi thêm người.',
          'Nếu có nút “Nhập ảnh để nhóm và chọn”, người chụp có thể nhập ảnh từ thư mục Drive đã cho phép xem qua liên kết. Ảnh xem trước được lưu riêng trong dự án và vẫn còn khi đổi quyền truy cập Drive.',
          'Sau khi hoàn thành dự án, mở Ảnh & retouch để xin phép khách dùng từng ảnh bàn giao làm portfolio. Khách có thể đồng ý hoặc từ chối. Ảnh được đồng ý có thể sao chép vào bộ ảnh nháp cá nhân.',
          'Nếu dùng Google Drive, hãy kiểm tra quyền truy cập ngay trong Drive. Khi cần ngừng chia sẻ, nhớ xem lại cả danh sách người được mời và chế độ truy cập bằng liên kết.',
        ],
        action: { label: 'Kiểm tra dự án', to: '/projects' },
      },
      {
        title: 'Phiên đăng nhập và bản nháp',
        paragraphs: [
          'FrameRoom dùng bộ nhớ trình duyệt để duy trì phiên đăng nhập, ghi nhớ ngôn ngữ và giao diện sáng hoặc tối. Một số bản nháp như tin nhắn chưa gửi chỉ được lưu trong thẻ đang mở.',
          'Trình duyệt cũng có thể lưu tạm ảnh đã xem để tải nhanh hơn. Xóa dữ liệu trang web có thể làm bạn mất bản nháp hoặc phải đăng nhập lại. Hãy lưu phần việc còn dang dở trước.',
        ],
      },
      {
        title: 'Khi dùng chung thiết bị',
        paragraphs: [
          'Khi xong việc, đăng xuất từ khu vực tài khoản và đóng các thẻ đang mở ảnh. Kiểm tra cả thư mục tải xuống nếu bạn đã lưu tệp về máy.',
          'Xóa dữ liệu trình duyệt không gỡ bộ ảnh đã đăng trên FrameRoom. Muốn thay đổi những gì khách nhìn thấy, hãy kiểm tra trạng thái hiển thị của bộ ảnh trong mục Tác phẩm.',
        ],
        action: { label: 'Mở hồ sơ tài khoản', to: '/profile' },
      },
    ],
  },
};

const en: Record<GuideTopic, Guide> = {
  support: {
    intro:
      'Find your next step, from getting into your account and booking a photographer to downloading your finished pictures.',
    sections: [
      {
        title: 'Sign in or reset your password',
        paragraphs: [
          'If you just signed up, follow the confirmation link in your email before signing in. Check your spam folder and the spelling of your email address if the message hasn’t arrived.',
          'Forgot your password? Enter the email you used to sign up. Open the most recent reset email and follow the link to choose a new password. If the link has expired, request another one.',
        ],
        action: { label: 'Reset your password', to: '/auth?mode=reset' },
      },
      {
        title: 'Find a photographer and ask about a time',
        paragraphs: [
          'In Explore, filter by location and genre. Open a profile to see recent work, package prices and reviews from previous clients.',
          'Select Availability next to Contact to jump to the calendar. Pick a time to draft a message and check it before sending. If the calendar is private, use Contact to ask about a date.',
        ],
        example:
          '“Six of us are looking for graduation photos in Da Nang on Saturday morning. Are you free between 9 and 11?”',
        action: { label: 'Find a photographer', to: '/explore' },
      },
      {
        title: 'Request and check a booking',
        paragraphs: [
          'Asking about a time in a message doesn’t reserve it. Open Services on the profile, choose a package and enter your preferred time, location and any requests for the shoot.',
          'Check Bookings for a reply. While the request is pending, double-check the date and package. If you need to move a confirmed shoot, message the photographer to agree on a new time.',
        ],
        action: { label: 'Check your bookings', to: '/bookings' },
      },
      {
        title: 'Choose photos and download your files',
        paragraphs: [
          'When your previews arrive, open the photos in the project linked to your booking. Choose your favourites, review the list and send it. You can pin a note to a specific part of a photo to explain an edit.',
          'For Google Drive previews, copy the exact filenames, including extensions, one per line. When the final set arrives, download the files and check that you have everything before confirming completion.',
        ],
        action: { label: 'Open your projects', to: '/projects' },
      },
      {
        title: 'Publish a collection on your profile',
        paragraphs: [
          'Photographers and studio managers can create an album from their portfolio. Check the owner, genre and cover photo before publishing.',
          'If a client can’t see an album, make sure the upload has finished and the album is published. A draft or hidden album won’t appear on your public profile. Only share photos you have permission to publish.',
        ],
        action: { label: 'Read the community guidelines', to: '/community' },
      },
    ],
  },
  community: {
    intro:
      'A shoot brings together people on both sides of the camera. Agree on how you’ll work and where photos can appear so everyone knows what to expect.',
    sections: [
      {
        title: 'Ask before sharing photos',
        paragraphs: [
          'Publish photographs you took or have permission to use. Ask the people pictured before including them on your public profile, even if you’ve already delivered the photos.',
          'Say which images you’d like to share and where. If a client agrees to just a few, set those aside before creating your album.',
        ],
        example:
          '“Could I put the two garden portraits on my FrameRoom profile? I’ll keep the indoor photos just for your family.”',
      },
      {
        title: 'Credit the team',
        paragraphs: [
          'Acknowledge the photographer, models, stylists and anyone else who helped. Ask how they’d like to be credited before sharing names.',
          'Choose the appropriate source label if you used AI. Make it clear when an image is a concept so clients know what to expect from the shoot.',
        ],
      },
      {
        title: 'Give thoughtful, specific feedback',
        paragraphs: [
          'Talk about outfits, poses and angles before the shoot. If someone wants to stop or try a different pose, pause and find an alternative together.',
          'When reviewing photos, point to the detail you want changed. A note about the light or framing is more useful than a comment on someone’s appearance.',
        ],
        example:
          '“I love the expression in this one. Could you soften the highlight on my forehead and keep the skin tone as it is?”',
      },
      {
        title: 'Report a concern',
        paragraphs: [
          'Sign in and open the photo, album or review you want checked. Choose Report, pick the closest reason and briefly describe what happened.',
          'If someone reused your photo, identify the original. Keep other people’s phone numbers, home addresses and private messages out of your description.',
        ],
        action: { label: 'Review photo privacy', to: '/privacy' },
      },
    ],
  },
  privacy: {
    intro:
      'Who can see your photos? What stays on this device? Check the details before sharing an album or working on a shared computer.',
    sections: [
      {
        title: 'Public profiles and albums',
        paragraphs: [
          'Visitors can view public photographer and studio profiles. Photos from a published album can appear on your profile, in search results and in Explore.',
          'Keep private photos out of your portfolio, even in draft albums. Someone with a direct link to a stored file can still view it after you hide the album on your profile.',
          'Look at the background as well as the caption before publishing. A house number, name badge or document on a desk can reveal more than you intend.',
        ],
      },
      {
        title: 'Project members and delivered files',
        paragraphs: [
          'People added to a project can view project information. Access to bookings and delivery files also depends on their role in the shoot. Check the username before adding anyone.',
          'When “Import photos for grouping” is available, photographers can import previews from a Drive folder already accessible by link. The previews are stored privately in the project and remain there if Drive sharing changes.',
          'After completion, open Photos & retouching to request portfolio permission for a delivered photo. The client can approve or decline. Approved photos can be copied into a personal draft.',
          'For Google Drive folders, check sharing in Drive itself. To stop sharing, review both the people with access and the settings for anyone with a link.',
        ],
        action: { label: 'Review your projects', to: '/projects' },
      },
      {
        title: 'Sign-in and drafts',
        paragraphs: [
          'FrameRoom uses browser storage to keep you signed in and remember your language and theme. Some drafts, including unsent messages, are stored in the current tab.',
          'Your browser may cache photos to load them faster. Clearing site data can remove drafts or sign you out. Save work you want to keep first.',
        ],
      },
      {
        title: 'On a shared device',
        paragraphs: [
          'Sign out from your account when you finish and close any tabs showing photos. Check the Downloads folder if you saved files to the device.',
          'Clearing browser data leaves published albums on FrameRoom. To change what visitors see, review the visibility of each album in your portfolio.',
        ],
        action: { label: 'Open your profile', to: '/profile' },
      },
    ],
  },
};

export const guides = { vi, en };
