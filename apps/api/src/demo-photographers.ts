// Generated once for the six explicit demo seed accounts.
export const demoPhotographers = [
  {
    email: 'photographer@frameroom.test',
    username: 'demo_linh',
    legacyName: 'Linh Nguyen',
    name: 'Ngô Ngọc Linh',
    genre: 'portrait',
    bio: 'Tôi chụp chân dung bằng ánh sáng tự nhiên, thường chọn một góc phố yên tĩnh hoặc nơi người được chụp thấy quen thuộc. Buổi chụp bắt đầu bằng một cuộc trò chuyện ngắn để biểu cảm và dáng đứng đến tự nhiên.',
  },
  {
    email: 'manager@frameroom.test',
    username: 'demo_minh',
    legacyName: 'Minh Tran',
    name: 'Vũ Nhật Minh',
    genre: 'fashion',
    bio: 'Điều tôi chú ý trước tiên khi chụp thời trang là cách chất vải chuyển động. Tôi thích bố cục kiểu tạp chí với ánh sáng có hướng, và thường để người mẫu làm một vài động tác đơn giản để trang phục hiện lên đúng tinh thần.',
  },
  {
    email: 'food@frameroom.test',
    username: 'demo_mai',
    legacyName: 'Mai Pham',
    name: 'Võ Hương Mai',
    genre: 'food',
    bio: 'Với tôi, một bức ảnh món ăn dễ gợi vị khi người xem nhìn thấy mặt cắt, lớp sốt hay hơi nóng. Tôi chuộng ánh sáng cửa sổ và tông màu ấm vừa phải để nguyên liệu vẫn trông như lúc món được bày ra.',
  },
  {
    email: 'wedding@frameroom.test',
    username: 'demo_an',
    legacyName: 'An Le',
    name: 'Đoàn Tú An',
    genre: 'wedding',
    bio: 'Trong ngày cưới, tôi dành nhiều thời gian quan sát những việc nhỏ diễn ra giữa các nghi thức. Tôi chỉ hướng dẫn nhẹ ở phần chân dung hai người. Phần còn lại tôi ghi lại theo nhịp tự nhiên của buổi lễ.',
  },
  {
    email: 'product@frameroom.test',
    username: 'demo_bao',
    legacyName: 'Bao Vu',
    name: 'Lê Gia Bảo',
    genre: 'product',
    bio: 'Tôi thích bắt đầu buổi chụp sản phẩm bằng một phông nền gọn và một nguồn sáng. Từ đó, tôi chỉnh bóng đổ và góc chụp sao cho thấy rõ vật liệu, đường nét và những chi tiết người mua muốn nhìn gần.',
  },
  {
    email: 'family@frameroom.test',
    username: 'demo_ha',
    legacyName: 'Ha Do',
    name: 'Phan Ngân Hà',
    genre: 'family',
    bio: 'Khi chụp gia đình, tôi thường rủ mọi người đi dạo hoặc chơi cùng nhau thay vì đứng yên theo hàng. Tôi tìm ánh sáng dịu và giữ màu ảnh gần với khung cảnh thật, để những cử chỉ quen thuộc của mỗi nhà hiện lên rõ hơn.',
  },
] as const;

export type DemoPhotographer = (typeof demoPhotographers)[number];

export const legacyDemoBio =
  'Synthetic educational account. Portfolio photographs are licensed demo references, not work by this fictional provider.';
