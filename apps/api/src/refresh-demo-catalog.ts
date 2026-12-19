import sharp from 'sharp';
import { v7 as uuidv7 } from 'uuid';

import { loadEnv } from './config/env.js';
import { PgDatabase } from './repositories/database.js';
import { MediaService, thumbnailPath } from './services/media.js';

interface DemoPersona {
  oldUsername: string;
  newUsername?: string;
  displayName: string;
  city: string;
  district: string;
  styles: string[];
  bio: string;
}

const personas: DemoPersona[] = [
  // Cosplay
  {
    oldUsername: 'demo_e1f324884d1b75c57844',
    newUsername: 'minhanh_cos',
    displayName: 'Trần Minh Anh',
    city: 'Hồ Chí Minh',
    district: 'Quận 3',
    styles: ['điện ảnh', 'ánh sáng màu', 'ngoại cảnh'],
    bio: 'Mình chuyên chụp cosplay theo hướng kể chuyện, ưu tiên ánh sáng đúng không khí nhân vật thay vì lạm dụng hiệu ứng. Trước buổi chụp mình luôn trao đổi kỹ góc mặt, đạo cụ và bảng màu.',
  },
  {
    oldUsername: 'demo_19cfbb8ae048c47ecc7c',
    newUsername: 'khangvu_photo',
    displayName: 'Vũ Gia Khang',
    city: 'Hồ Chí Minh',
    district: 'Bình Thạnh',
    styles: ['studio tối', 'tương phản cao', 'hậu kỳ chỉn chu'],
    bio: 'Đam mê dựng ánh sáng cho nhân vật game và anime. Mình thường phối thêm gel màu và khói nhẹ tại studio để tôn phục trang, giáp và các chi tiết nhỏ trên trang phục.',
  },
  {
    oldUsername: 'ptg_cosplay',
    displayName: 'Hà Đăng Khôi',
    city: 'Hồ Chí Minh',
    district: 'Quận 10',
    styles: ['tự nhiên', 'ngoại cảnh', 'bố cục rộng'],
    bio: 'Chụp cosplay tại Sài Gòn hơn 3 năm. Mình thích đưa nhân vật ra bối cảnh thực tế như sân thượng, công viên hoặc kiến trúc cổ để bộ ảnh vừa có chất giả tưởng vừa gần gũi.',
  },

  // Drink
  {
    oldUsername: 'demo_b32f24e927b21ec40551',
    newUsername: 'thaovy_still',
    displayName: 'Nguyễn Thảo Vy',
    city: 'Hồ Chí Minh',
    district: 'Quận 1',
    styles: ['tối giản', 'ánh sáng cứng', 'chân thực'],
    bio: 'Mình chụp đồ uống cho quán cà phê, trà và thương hiệu đóng chai. Tập trung vào độ trong của đá, bọt sữa và giọt nước đọng để mỗi ly nhìn vào là muốn gọi thử ngay.',
  },
  {
    oldUsername: 'demo_8157a604ba28c3ad5634',
    newUsername: 'duyanh_beverage',
    displayName: 'Lê Duy Anh',
    city: 'Hà Nội',
    district: 'Tây Hồ',
    styles: ['tông ấm', 'lifestyle', 'quán cà phê'],
    bio: 'Thích lang thang các quán nhỏ quanh Hồ Tây để chụp menu và không gian pha chế. Ảnh của mình thiên về cảm giác đời thường, giữ đúng màu thực tế của trà, cà phê và bánh ngọt.',
  },
  {
    oldUsername: 'demo_8a9573d1bb8ff49f9750',
    newUsername: 'nhuhuynh_bar',
    displayName: 'Huỳnh Tâm Như',
    city: 'Hồ Chí Minh',
    district: 'Quận 3',
    styles: ['tông trầm', 'ánh sáng xiên', 'cocktail'],
    bio: 'Chụp cocktail và đồ uống signature cho bar, bistro. Mình chuộng ánh sáng xiên có bóng đổ sâu để làm nổi sắc màu của rượu và đường nét ly thủy tinh.',
  },

  // Event
  {
    oldUsername: 'event_ptg',
    displayName: 'Đào Lê Hoàng',
    city: 'Hồ Chí Minh',
    district: 'Quận 1',
    styles: ['phóng sự', 'bắt khoảnh khắc', 'ánh sáng sân khấu'],
    bio: 'Chụp sự kiện doanh nghiệp, hội thảo và lễ ra mắt sản phẩm. Mình ưu tiên di chuyển gọn nhẹ, bám sát diễn biến để ghi đủ nhân vật chính lẫn những cái bắt tay tự nhiên.',
  },
  {
    oldUsername: 'ptg_event',
    displayName: 'Lê Thu Giang',
    city: 'Hà Nội',
    district: 'Ba Đình',
    styles: ['tự nhiên', 'chân thực', 'tốc độ nhanh'],
    bio: 'Nhận chụp workshop, triển lãm và tiệc nhỏ nội bộ. Mình chú trọng màu da trung thực dưới ánh đèn hội trường và trả ảnh chọn lọc nhanh để khách kịp truyền thông.',
  },
  {
    oldUsername: 'demo_6294bec7cf9bf5d9f31c',
    newUsername: 'quocthai_events',
    displayName: 'Phạm Quốc Thái',
    city: 'Đà Nẵng',
    district: 'Hải Châu',
    styles: ['sự kiện', 'đêm hội', 'góc rộng'],
    bio: 'Đồng hành cùng các chương trình âm nhạc, team building và hội nghị tại Đà Nẵng. Mình hay kết hợp góc rộng lấy toàn cảnh sân khấu và ống kính tiêu cự dài cho biểu cảm khán giả.',
  },

  // Family
  {
    oldUsername: 'demo_9b4b90f7f11db3e03037',
    newUsername: 'baotram_home',
    displayName: 'Đỗ Bảo Trâm',
    city: 'Hồ Chí Minh',
    district: 'Phú Nhuận',
    styles: ['gia đình', 'ấm áp', 'ánh sáng cửa sổ'],
    bio: 'Mình chuyên chụp gia đình tại nhà và công viên. Thay vì yêu cầu mọi người nhìn vào máy cười cùng lúc, mình thích để ba mẹ và các bé tự chơi để giữ lại tiếng cười thật nhất.',
  },
  {
    oldUsername: 'family_ptg',
    displayName: 'Nguyễn Anh Dũng',
    city: 'Hồ Chí Minh',
    district: 'Quận 7',
    styles: ['đời thường', 'màu film dịu', 'trẻ nhỏ'],
    bio: 'Bố hai nhóc nên rất hiểu nhịp chơi của trẻ con. Mình thường chọn buổi sáng sớm nắng dịu và luôn kiên nhẫn đợi khoảnh khắc tự nhiên nhất của cả nhà.',
  },
  {
    oldUsername: 'ptg_family',
    displayName: 'Hoàng Việt Anh',
    city: 'Hà Nội',
    district: 'Cầu Giấy',
    styles: ['tự nhiên', 'tông kem', 'ngoại cảnh'],
    bio: 'Lưu lại những buổi dạo phố, sinh nhật và kỷ niệm nhiều thế hệ của gia đình. Phong cách chỉnh màu nhẹ nhàng, trong trẻo để xem lại sau nhiều năm vẫn thấy gần gũi.',
  },

  // Fashion
  {
    oldUsername: 'demo_9fdebe1f22f4eaa5a4d4',
    newUsername: 'hanhi_lookbook',
    displayName: 'Bùi Hạ Nhi',
    city: 'Hồ Chí Minh',
    district: 'Quận 1',
    styles: ['lookbook', 'tối giản', 'chất liệu'],
    bio: 'Chụp lookbook cho local brand và cửa hàng thiết kế. Mình chú ý cách rủ của vải, phom dáng khi bước đi và ánh sáng gọn để trang phục luôn là nhân vật chính.',
  },
  {
    oldUsername: 'fashion_ptg',
    displayName: 'Phan Thanh Phong',
    city: 'Hồ Chí Minh',
    district: 'Quận 4',
    styles: ['editorial', 'ngoại cảnh đô thị', 'tông lạnh'],
    bio: 'Ưa thích chụp thời trang đường phố quanh trung tâm Sài Gòn vào sáng sớm. Phối hợp góc máy thấp và chuyển động tự nhiên để bộ ảnh có nhịp điệu và cá tính riêng.',
  },
  {
    oldUsername: 'ptg_fashion',
    displayName: 'Phạm Bảo Ngọc',
    city: 'Hà Nội',
    district: 'Hoàn Kiếm',
    styles: ['áo dài', 'vintage', 'ánh sáng tự nhiên'],
    bio: 'Tập trung vào thời trang nữ, linen và áo dài truyền thống. Mình thích gam màu dịu, hậu cảnh kiến trúc cũ và cách hướng dẫn dáng nhẹ nhàng, không bị gượng.',
  },

  // Food
  {
    oldUsername: 'demo_71421a9edcb415936687',
    newUsername: 'quynhchi_table',
    displayName: 'Trịnh Quỳnh Chi',
    city: 'Hồ Chí Minh',
    district: 'Quận 3',
    styles: ['ẩm thực', 'ánh sáng xiên', 'màu thật'],
    bio: 'Mình chụp món ăn cho nhà hàng, tiệm bánh và các thương hiệu thực phẩm. Luôn giữ độ tươi của rau, độ bóng của nước sốt để thực đơn vừa đẹp mắt vừa đúng món thực tế.',
  },
  {
    oldUsername: 'demo_48e761e2178595675aec',
    newUsername: 'namphuong_food',
    displayName: 'Ngô Nam Phương',
    city: 'Đà Nẵng',
    district: 'Sơn Trà',
    styles: ['flatlay', 'bàn ăn', 'ấm cúng'],
    bio: 'Thích chụp bàn tiệc đầy đặn từ góc trên xuống kết hợp vài tấm cận cảnh đũa gắp, khói bay. Phù hợp cho nhà hàng Việt, quán ăn gia đình và chiến dịch khai trương.',
  },
  {
    oldUsername: 'demo_27b1ac8665a09cc7439b',
    newUsername: 'tunghoang_eats',
    displayName: 'Hoàng Thanh Tùng',
    city: 'Hà Nội',
    district: 'Đống Đa',
    styles: ['ẩm thực đêm', 'tương phản', 'cận cảnh'],
    bio: 'Chụp chuyên sâu đồ nướng, món nước và bếp mở. Mình hay mang đèn nhỏ di động để có thể setup ngay tại quán mà không làm gián đoạn giờ phục vụ.',
  },

  // Outdoor
  {
    oldUsername: 'demo_623c0697712efc4664f8',
    newUsername: 'tuankiet_out',
    displayName: 'Nguyễn Tuấn Kiệt',
    city: 'Hồ Chí Minh',
    district: 'Thủ Đức',
    styles: ['nắng chiều', 'tự do', 'đường phố'],
    bio: 'Thích chụp chân dung ngoài trời vào khung giờ 4–5 giờ chiều. Mình thường chọn công viên, bờ sông hoặc con hẻm nhiều cây xanh để ánh nắng lọc qua tự nhiên nhất.',
  },
  {
    oldUsername: 'demo_1585b5f273815b5e252f',
    newUsername: 'khanhlinh_roam',
    displayName: 'Võ Khánh Linh',
    city: 'Đà Nẵng',
    district: 'Ngũ Hành Sơn',
    styles: ['biển', 'trong trẻo', 'góc rộng'],
    bio: 'Nhận chụp du lịch, cặp đôi và chân dung dọc bờ biển Đà Nẵng – Hội An. Ưu tiên sự thoải mái, không khí gió biển và bảng màu xanh dịu.',
  },
  {
    oldUsername: 'demo_fb77a8068a981daff3d8',
    newUsername: 'giahuy_wander',
    displayName: 'Lý Gia Huy',
    city: 'Lâm Đồng',
    district: 'Đà Lạt',
    styles: ['sương sớm', 'màu film', 'thiên nhiên'],
    bio: 'Sống và làm việc tại Đà Lạt. Mình thích những buổi chụp sáng sớm trên đồi thông, ven hồ hoặc trong vườn cà phê yên tĩnh với tông màu hơi cổ điển.',
  },

  // Portrait
  {
    oldUsername: 'demo_4c1bfbc7b4e53cf21d7d',
    newUsername: 'phuonguy_portrait',
    displayName: 'Đinh Phương Uyên',
    city: 'Hồ Chí Minh',
    district: 'Quận 1',
    styles: ['chân dung nữ', 'dịu dàng', 'ánh sáng tự nhiên'],
    bio: 'Chụp chân dung cá nhân cho những ai hay ngại ống kính. Mình trò chuyện nhiều hơn là chỉnh dáng cứng nhắc, để bạn thấy nhẹ nhàng và nhận ra nét đẹp riêng trong từng ảnh.',
  },
  {
    oldUsername: 'demo_7ebffdade681611de7c4',
    newUsername: 'hoangphuc_frames',
    displayName: 'Mai Hoàng Phúc',
    city: 'Hà Nội',
    district: 'Hai Bà Trưng',
    styles: ['điện ảnh', 'ánh sáng cửa sổ', 'đen trắng'],
    bio: 'Mình thích chụp chân dung bằng ống kính 50mm và ánh sáng một bên từ cửa sổ. Hướng tới sự chân thật, giữ lại kết cấu da tự nhiên và chiều sâu ánh mắt.',
  },
  {
    oldUsername: 'ptg_portrait',
    displayName: 'Phạm Minh Đức',
    city: 'Hồ Chí Minh',
    district: 'Phú Nhuận',
    styles: ['headshot', 'tối giản', 'studio'],
    bio: 'Chụp ảnh hồ sơ cá nhân, tác giả, nghệ sĩ và doanh nhân. Phông nền gọn gàng, ánh sáng tôn khuôn mặt và hậu kỳ tiết chế để ảnh dùng được lâu dài.',
  },

  // Product
  {
    oldUsername: 'demo_f5bcb534f667076a58c3',
    newUsername: 'tiendat_studio',
    displayName: 'Lương Tiến Đạt',
    city: 'Hồ Chí Minh',
    district: 'Gò Vấp',
    styles: ['mỹ phẩm', 'nền sạch', 'bóng đổ cứng'],
    bio: 'Chụp sản phẩm mỹ phẩm, nước hoa và phụ kiện cho sàn thương mại điện tử lẫn chiến dịch mạng xã hội. Kiểm soát phản chiếu và chi tiết bao bì kỹ càng ngay từ lúc bấm máy.',
  },
  {
    oldUsername: 'demo_0a7f62c3c65dd0fb39a0',
    newUsername: 'yenvi_objects',
    displayName: 'Hồ Yến Vi',
    city: 'Hồ Chí Minh',
    district: 'Quận 2',
    styles: ['tối giản', 'đạo cụ tự nhiên', 'gốm sứ'],
    bio: 'Yêu thích các sản phẩm thủ công như gốm, nến thơm, tinh dầu và trang sức. Mình thường phối với vải lanh, đá tự nhiên và nắng xiên để tạo cảm giác tinh tế, dễ chịu.',
  },
  {
    oldUsername: 'demo_e601fa7910e451163b19',
    newUsername: 'quangminh_packshot',
    displayName: 'Trần Quang Minh',
    city: 'Hồ Chí Minh',
    district: 'Tân Bình',
    styles: ['packshot', 'quảng cáo', 'đồng bộ'],
    bio: 'Hỗ trợ nhãn hàng chuẩn bị trọn bộ ảnh sản phẩm nền trắng, lifestyle và banner quảng cáo. Làm việc theo brief rõ ràng, đúng kích thước kênh bán hàng và đúng tiến độ.',
  },

  // Tet Holiday
  {
    oldUsername: 'demo_a2de8c31d1176b10b815',
    newUsername: 'myduyen_tet',
    displayName: 'Phạm Mỹ Duyên',
    city: 'Hồ Chí Minh',
    district: 'Quận 5',
    styles: ['áo dài', 'màu đỏ ấm', 'chợ hoa'],
    bio: 'Mỗi dịp cuối năm mình nhận chụp áo dài tại khu phố cổ, chùa và chợ hoa. Thích giữ màu sắc rực rỡ vừa phải để ảnh vẫn sang và đượm không khí Tết xưa.',
  },
  {
    oldUsername: 'demo_29dcd09a83c8b7286517',
    newUsername: 'thanhha_spring',
    displayName: 'Vũ Thanh Hà',
    city: 'Hà Nội',
    district: 'Hoàn Kiếm',
    styles: ['tết hà nội', 'màu film', 'phố cổ'],
    bio: 'Chụp Tết ở Hà Nội cùng hoa đào, cúc họa mi và các con ngõ nhỏ quanh Hồ Gươm. Ảnh mang hơi hướng dịu nhẹ, trầm ấm như một tấm bưu thiếp đầu năm.',
  },
  {
    oldUsername: 'demo_57b6dad544add6d57add',
    newUsername: 'anhkiet_ao_dai',
    displayName: 'Cao Anh Kiệt',
    city: 'Hồ Chí Minh',
    district: 'Bình Thạnh',
    styles: ['cổ phục', 'ngoại cảnh', 'sum họp'],
    bio: 'Nhận chụp cá nhân, cặp đôi và gia đình dịp Tết với áo dài và cổ phục Việt. Mình chuẩn bị sẵn vài gợi ý góc chụp và đạo cụ quạt, bao lì xì để buổi chụp nhẹ nhàng.',
  },

  // Wedding
  {
    oldUsername: 'wedding_ptg',
    displayName: 'Lê Ngọc Tuyền',
    city: 'Hồ Chí Minh',
    district: 'Quận 3',
    styles: ['cưới tự nhiên', 'phóng sự', 'ấm áp'],
    bio: 'Mình ghi lại ngày cưới theo cách nhẹ nhàng nhất: ít sắp đặt, nhiều quan sát. Từ lúc chuẩn bị áo dài buổi sáng đến cái ôm cuối tiệc, mọi khoảnh khắc đều được kể trọn vẹn.',
  },
  {
    oldUsername: 'ptg_wedding',
    displayName: 'Đặng Hoàng Nam',
    city: 'Đà Nẵng',
    district: 'Hải Châu',
    styles: ['pre-wedding', 'ngoại cảnh', 'tự do'],
    bio: 'Chụp pre-wedding tại Đà Nẵng, Hội An và Đà Lạt. Mình thích những buổi chụp như một chuyến đi chơi ngắn của hai bạn, nơi ảnh cưới phản ánh đúng tính cách riêng.',
  },
  {
    oldUsername: 'demo_20b6046a42a688b8f939',
    newUsername: 'thuytrang_bridal',
    displayName: 'Nguyễn Thùy Trang',
    city: 'Hà Nội',
    district: 'Tây Hồ',
    styles: ['tối giản', 'thanh lịch', 'tông kem'],
    bio: 'Chụp lễ ăn hỏi, tiệc cưới thân mật và chân dung cô dâu chú rể. Phong cách thanh lịch, tập trung vào cảm xúc thật của hai gia đình và những chi tiết nhỏ trên bàn tiệc.',
  },

  // Yearbook
  {
    oldUsername: 'demo_c2ec6d11f322c80b7283',
    newUsername: 'hoanglong_kyyeu',
    displayName: 'Đoàn Hoàng Long',
    city: 'Hồ Chí Minh',
    district: 'Quận 10',
    styles: ['kỷ yếu', 'năng động', 'tập thể'],
    bio: 'Đồng hành cùng nhiều lớp đại học và cấp 3 dịp chia tay trường. Mình dẫn dắt tạo dáng nhanh gọn, vui vẻ để cả lớp có đủ ảnh tập thể lẫn khoảnh khắc riêng với nhóm bạn thân.',
  },
  {
    oldUsername: 'demo_6e5454a9f7efc3ab08b6',
    newUsername: 'tuyetnhi_youth',
    displayName: 'Trương Tuyết Nhi',
    city: 'Hà Nội',
    district: 'Đống Đa',
    styles: ['thanh xuân', 'ánh sáng tự nhiên', 'màu trong'],
    bio: 'Chụp kỷ yếu theo phong cách nhật ký học đường, ít concept cầu kỳ, giữ trọn đồng phục, sân trường và nụ cười đúng tuổi học trò.',
  },
  {
    oldUsername: 'demo_f7edae8fe9b03bed982f',
    newUsername: 'duykhanh_class',
    displayName: 'Phan Duy Khánh',
    city: 'Đà Nẵng',
    district: 'Thanh Khê',
    styles: ['kỷ yếu', 'ngoại cảnh', 'phim trường'],
    bio: 'Nhận chụp kỷ yếu lớp, nhóm bạn và chân dung tốt nghiệp tại Đà Nẵng. Hỗ trợ lên lịch trình chi tiết từng buổi và bàn giao ảnh sớm để cả lớp kịp lưu giữ.',
  },
];

interface PhotographerRow {
  photographerId: string;
  userId: string;
  userName: string;
  displayName: string;
  coverPath: string | null;
  avatarPath: string | null;
}

interface ImageRow {
  storagePath: string;
  width: number | null;
  height: number | null;
}

function pickCoverAndAvatar(images: ImageRow[]) {
  if (!images.length) return { cover: undefined, avatar: undefined };
  const withDims = images.filter(
    (img) => img.width && img.height && img.width > 0 && img.height > 0,
  );
  const pool = withDims.length ? withDims : images;
  // Prefer landscape / widest high-res photo for the 3:1 cover banner.
  const coverSorted = [...pool].sort((a, b) => {
    const ratioA = (a.width ?? 1) / (a.height ?? 1);
    const ratioB = (b.width ?? 1) / (b.height ?? 1);
    const scoreA = (ratioA >= 1.25 ? 10 : 0) + Math.min(ratioA, 3) * 2 + (a.width ?? 0) / 1000;
    const scoreB = (ratioB >= 1.25 ? 10 : 0) + Math.min(ratioB, 3) * 2 + (b.width ?? 0) / 1000;
    return scoreB - scoreA;
  });
  const cover = coverSorted[0];
  // Pick a distinct photo for avatar, preferring square or vertical portrait framing.
  const avatarPool = pool.filter((img) => img.storagePath !== cover.storagePath);
  const avatarSorted = [...(avatarPool.length ? avatarPool : pool)].sort((a, b) => {
    const ratioA = (a.width ?? 1) / (a.height ?? 1);
    const ratioB = (b.width ?? 1) / (b.height ?? 1);
    const distA = Math.abs(ratioA - 0.85);
    const distB = Math.abs(ratioB - 0.85);
    return distA - distB;
  });
  const avatar = avatarSorted[0];
  return { cover, avatar };
}

async function encodeAndUpload(
  media: MediaService,
  bucket: 'profile-covers' | 'avatars',
  userId: string,
  sourceBytes: Buffer,
  width: number,
  height: number,
  thumbWidth: number,
  thumbHeight: number,
) {
  const path = `${userId}/${uuidv7()}.webp`;
  const main = await sharp(sourceBytes, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(width, height, { fit: 'cover', position: 'attention' })
    .webp({ quality: 86, smartSubsample: true })
    .toBuffer();
  const thumb = await sharp(sourceBytes, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(thumbWidth, thumbHeight, { fit: 'cover', position: 'attention' })
    .webp({ quality: 80, smartSubsample: true })
    .toBuffer();
  await media.put(bucket, path, main, 'image/webp', true);
  await media.put(bucket, thumbnailPath(path), thumb, 'image/webp', true);
  return path;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const env = loadEnv();
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const db = new PgDatabase(env.DATABASE_URL);
  const media = new MediaService(env);
  try {
    const rows = await db.run(null, async (tx) => {
      return tx.rows<PhotographerRow>(`
        select p.id as photographer_id, p.user_id, pr.user_name, pr.display_name,
               p.cover_path, pr.avatar_path
        from photographers p
        join profiles pr on pr.id = p.user_id
        where p.bio like 'Educational demo profile%'
        order by pr.user_name
      `);
    });
    const byUsername = new Map(rows.map((row) => [row.userName, row]));
    const summary: Array<{
      oldUsername: string;
      newUsername: string;
      displayName: string;
      city: string;
      status: string;
      cover?: string;
      avatar?: string;
    }> = [];

    const matched = personas
      .map((persona) => ({ persona, row: byUsername.get(persona.oldUsername) }))
      .filter((item): item is { persona: DemoPersona; row: PhotographerRow } => Boolean(item.row));

    if (!apply) {
      for (const { persona, row } of matched) {
        summary.push({
          oldUsername: row.userName,
          newUsername: persona.newUsername ?? row.userName,
          displayName: persona.displayName,
          city: `${persona.district}, ${persona.city}`,
          status: 'preview',
        });
      }
      process.stdout.write(
        JSON.stringify({ mode: 'preview', count: summary.length, items: summary }, null, 2) + '\n',
      );
      return;
    }

    const queue = [...matched];
    const concurrency = 4;
    async function worker() {
      while (queue.length) {
        const item = queue.shift()!;
        const { persona, row } = item;
        const images = await db.run(null, (tx) =>
          tx.rows<ImageRow>(
            `select pi.storage_path, pi.width, pi.height
             from portfolios pf
             join portfolio_images pi on pi.portfolio_id = pf.id
             where pf.photographer_id = $1 and pf.deleted_at is null and pf.status = 'published'
               and pi.is_hidden = false
             order by pf.published_at desc nulls last, pi.sort_order, pi.created_at
             limit 80`,
            [row.photographerId],
          ),
        );
        const { cover, avatar } = pickCoverAndAvatar(images);
        let coverPath = row.coverPath;
        let avatarPath = row.avatarPath;

        if (cover) {
          const coverBytes = await media.download('portfolio-images', cover.storagePath);
          coverPath = await encodeAndUpload(
            media,
            'profile-covers',
            row.userId,
            coverBytes,
            1800,
            600,
            320,
            107,
          );
        }
        if (avatar) {
          const avatarBytes = await media.download('portfolio-images', avatar.storagePath);
          avatarPath = await encodeAndUpload(
            media,
            'avatars',
            row.userId,
            avatarBytes,
            512,
            512,
            320,
            320,
          );
        }

        const nextUsername = persona.newUsername ?? row.userName;
        await db.run(null, async (tx) => {
          await tx.execute(
            `update profiles
             set display_name = $2,
                 user_name = $3,
                 avatar_path = coalesce($4, avatar_path)
             where id = $1`,
            [row.userId, persona.displayName, nextUsername, avatarPath],
          );
          await tx.execute(
            `update photographers
             set display_name = $2,
                 bio = $3,
                 city = $4,
                 district = $5,
                 styles = $6,
                 cover_path = coalesce($7, cover_path)
             where id = $1`,
            [
              row.photographerId,
              persona.displayName,
              persona.bio,
              persona.city,
              persona.district,
              persona.styles,
              coverPath,
            ],
          );
        });
        summary.push({
          oldUsername: row.userName,
          newUsername: nextUsername,
          displayName: persona.displayName,
          city: `${persona.district}, ${persona.city}`,
          status: 'updated',
          cover: coverPath ?? undefined,
          avatar: avatarPath ?? undefined,
        });
        process.stdout.write(
          `Updated ${row.userName} -> ${nextUsername} (${persona.displayName})\n`,
        );
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    process.stdout.write(
      JSON.stringify({ mode: 'applied', count: summary.length }, null, 2) + '\n',
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  process.stderr.write(
    (error instanceof Error ? (error.stack ?? error.message) : String(error)) + '\n',
  );
  process.exitCode = 1;
});
