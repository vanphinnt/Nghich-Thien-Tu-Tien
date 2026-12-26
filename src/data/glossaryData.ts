// ============================================================================
// STAGE 12.5 – IN-GAME GLOSSARY & ABBREVIATION DICTIONARY (Single Source)
// Every abbreviation and term here is verified against real UI text & mechanics.
// ============================================================================

export type GlossaryCategoryId =
  | 'all'
  | 'stats'
  | 'combat'
  | 'cultivation'
  | 'realms'
  | 'economy'
  | 'world'
  | 'items';

export interface GlossaryCategoryMeta {
  id: GlossaryCategoryId;
  label: string;
}

export interface GlossaryEntry {
  id: string;
  abbr: string;
  fullName: string;
  category: Exclude<GlossaryCategoryId, 'all'>;
  summary: string;
  example?: string;
}

export const GLOSSARY_CATEGORIES: GlossaryCategoryMeta[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'stats', label: 'Chỉ số' },
  { id: 'combat', label: 'Chiến đấu' },
  { id: 'cultivation', label: 'Tu luyện' },
  { id: 'realms', label: 'Cảnh giới' },
  { id: 'economy', label: 'Tài nguyên' },
  { id: 'world', label: 'Thế giới & Thời gian' },
  { id: 'items', label: 'Phẩm cấp & Vật phẩm' },
];

export const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  // ---- Chỉ số ----
  {
    id: 'stat_hp',
    abbr: 'HP',
    fullName: 'Sinh Mệnh (Khí Huyết)',
    category: 'stats',
    summary: 'Lượng máu hiện tại và tối đa của tu sĩ hoặc yêu thú. Khi HP về 0 trong chiến đấu sẽ thất bại hoặc trọng thương.',
    example: 'HP 230/230 nghĩa là đầy máu.',
  },
  {
    id: 'stat_mp',
    abbr: 'MP',
    fullName: 'Linh Lực (Chân Nguyên)',
    category: 'stats',
    summary: 'Năng lượng tiêu hao khi thi triển pháp thuật, kỹ năng chủ động, ngự không phi hành hoặc kích hoạt trận pháp.',
    example: 'Chiêu tốn 18 MP cần ít nhất 18 linh lực để thi triển.',
  },
  {
    id: 'stat_atk',
    abbr: 'ATK',
    fullName: 'Công Kích',
    category: 'stats',
    summary: 'Sức tấn công cơ bản quyết định sát thương gốc của đòn đánh thường và đa số kỹ năng.',
    example: 'ATK +25 từ kiếm pháp giúp tăng sát thương mỗi lượt.',
  },
  {
    id: 'stat_def',
    abbr: 'DEF',
    fullName: 'Phòng Ngự',
    category: 'stats',
    summary: 'Khả năng giảm trừ sát thương nhận vào từ đòn đánh của đối thủ.',
    example: 'Đeo giáp tăng DEF +18 giúp trụ vững trước yêu thú.',
  },
  {
    id: 'stat_spd',
    abbr: 'SPD',
    fullName: 'Thân Pháp / Tốc Độ',
    category: 'stats',
    summary: 'Quyết định thứ tự ra đòn trong chiến đấu theo lượt và ảnh hưởng khả năng trốn thoát.',
    example: 'Tu sĩ có SPD cao hơn sẽ hành động trước.',
  },
  {
    id: 'stat_crit',
    abbr: 'CRIT',
    fullName: 'Tỷ Lệ Bạo Kích (Chí Mạng)',
    category: 'stats',
    summary: 'Xác suất gây sát thương bạo kích mạnh hơn bình thường. Đi kèm chỉ số ST bạo kích.',
    example: 'CRIT 15% nghĩa là trung bình 100 đòn có khoảng 15 đòn chí mạng.',
  },
  {
    id: 'stat_st',
    abbr: 'ST',
    fullName: 'Sát Thương',
    category: 'stats',
    summary: 'Viết tắt của chỉ số cộng thêm sát thương theo nhóm như ST bạo kích, ST kỹ năng, ST ngũ hành hoặc ST yêu thú.',
    example: 'ST bạo kích 160% nghĩa là đòn chí mạng gây 1,6× sát thương.',
  },
  {
    id: 'stat_eva_acc',
    abbr: 'EVA / ACC',
    fullName: 'Né Tránh / Chính Xác',
    category: 'stats',
    summary: 'EVA tăng khả năng tránh đòn của địch; ACC giúp đánh trúng mục tiêu có thân pháp cao.',
  },
  {
    id: 'stat_pen_res',
    abbr: 'PEN / RES',
    fullName: 'Xuyên Giáp / Kháng Tính',
    category: 'stats',
    summary: 'PEN bỏ qua một phần phòng ngự địch; RES giảm sát thương nguyên tố hoặc tỷ lệ dính hiệu ứng xấu.',
  },
  {
    id: 'stat_lv',
    abbr: 'Lv.',
    fullName: 'Cấp Độ / Độ Nguy Hiểm',
    category: 'stats',
    summary: 'Biểu thị cấp độ của linh thú, linh mạch hoặc mức độ nguy hiểm của địa điểm trên bản đồ.',
    example: 'Lv.4 nguy hiểm hơn Lv.1 và thường có yêu thú mạnh hơn.',
  },
  {
    id: 'stat_lifespan',
    abbr: 'Tuổi/Thọ nguyên',
    fullName: 'Số Tuổi Hiện Tại / Thọ Nguyên Tối Đa',
    category: 'stats',
    summary: 'Hiển thị ở thanh thông tin đầu màn hình. Đột phá đại cảnh giới giúp tăng thọ nguyên; cạn thọ nguyên sẽ tọa hóa.',
    example: '18/85 nghĩa là 18 tuổi, thọ nguyên tối đa 85 năm.',
  },

  // ---- Chiến đấu ----
  {
    id: 'combat_aoe',
    abbr: 'AoE',
    fullName: 'Đòn Diện Rộng',
    category: 'combat',
    summary: 'Kỹ năng đánh trúng tất cả kẻ địch cùng lúc trên sân đấu.',
    example: 'Thích hợp dọn nhiều yêu thú cấp thấp.',
  },
  {
    id: 'combat_dot',
    abbr: 'DoT',
    fullName: 'Sát Thương Theo Lượt',
    category: 'combat',
    summary: 'Hiệu ứng duy trì như Độc, Bỏng, Huyết Sát gây mất máu lặp lại vào mỗi lượt kế tiếp.',
  },
  {
    id: 'combat_cc',
    abbr: 'CC',
    fullName: 'Khống Chế',
    category: 'combat',
    summary: 'Hiệu ứng làm chậm, choáng, đóng băng hoặc trói buộc khiến mục tiêu mất lượt hoặc suy yếu.',
  },
  {
    id: 'combat_cd',
    abbr: 'CD / Hồi L',
    fullName: 'Thời Gian Hồi Chiêu',
    category: 'combat',
    summary: 'Số lượt cần chờ sau khi dùng kỹ năng trước khi có thể thi triển lại.',
    example: 'Hồi 2L nghĩa là chờ 2 lượt chiến đấu nữa.',
  },
  {
    id: 'combat_combo',
    abbr: 'Hợp Kích',
    fullName: 'Tuyệt Kỹ Hợp Kích',
    category: 'combat',
    summary: 'Đòn phối hợp giữa hai hệ hoặc giữa chủ nhân và linh thú/đồng hành gây sát thương vượt trội.',
  },
  {
    id: 'combat_khac_sinh',
    abbr: 'Tương Sinh / Khắc',
    fullName: 'Quan Hệ Ngũ Hành & Nguyên Tố',
    category: 'combat',
    summary: 'Khắc chế tăng sát thương đánh vào địch; tương sinh cộng hưởng sức mạnh; miễn nhiễm vô hiệu hóa sát thương hệ đó.',
    example: 'Thủy khắc Hỏa, Kim khắc Mộc, Mộc sinh Hỏa.',
  },
  {
    id: 'combat_dao_ngan',
    abbr: 'Đạo Ngân',
    fullName: 'Dấu Ấn Thương Tổn Đạo Cơ',
    category: 'combat',
    summary: 'Hậu quả vĩnh viễn khi kích hoạt cơ chế sinh tử khẩn cấp (Nhiên Huyết khi HP ≤ 28%). Làm giảm tỷ lệ đột phá về sau.',
  },

  // ---- Tu luyện ----
  {
    id: 'cult_exp',
    abbr: 'EXP / TV',
    fullName: 'Tu Vi / Kinh Nghiệm Lĩnh Ngộ',
    category: 'cultivation',
    summary: 'EXP thanh đầu là Tu Vi (TV) để lên tiểu cảnh giới. Trong mục Công pháp, EXP lĩnh ngộ giúp nâng cấp công pháp lên Viên Mãn.',
    example: '0 / 450 EXP (0%) nghĩa là cần 450 tu vi để lên tầng tiếp.',
  },
  {
    id: 'cult_ngo_tinh',
    abbr: 'Ngộ Tính',
    fullName: 'Tư Chất Lĩnh Ngộ',
    category: 'cultivation',
    summary: 'Quyết định tốc độ lĩnh ngộ công pháp, khả năng suy diễn bí tịch và phá giải di tích cổ.',
  },
  {
    id: 'cult_can_cot',
    abbr: 'Căn Cốt',
    fullName: 'Thể Chất Nền Tảng',
    category: 'cultivation',
    summary: 'Ảnh hưởng tốc độ hấp thu linh khí, độ bền thân thể và điều kiện gia nhập một số tông môn.',
  },
  {
    id: 'cult_than_thuc',
    abbr: 'Thần Thức',
    fullName: 'Sức Mạnh Tinh Thần',
    category: 'cultivation',
    summary: 'Giúp do thám bí mật địa điểm, khống chế pháp bảo, kháng tâm ma và tăng hiệu quả đột phá.',
  },
  {
    id: 'cult_dao_tam',
    abbr: 'Đạo Tâm',
    fullName: 'Bản Lĩnh Tâm Cảnh',
    category: 'cultivation',
    summary: 'Phản ánh độ kiên định của tu sĩ khi đối mặt thiên kiếp, ma chướng và các lựa chọn nhân quả.',
  },
  {
    id: 'cult_dan_doc',
    abbr: 'Đan Độc',
    fullName: 'Độc Tố Tích Tụ Từ Đan Dược',
    category: 'cultivation',
    summary: 'Dùng quá nhiều đan dược liên tục làm tích tụ đan độc, giảm hiệu quả tu luyện và đột phá cho đến khi thanh lọc.',
  },
  {
    id: 'cult_vien_man',
    abbr: 'Viên Mãn / Dị Hóa',
    fullName: 'Cảnh Giới Đỉnh Cao Của Công Pháp',
    category: 'cultivation',
    summary: 'Khi công pháp đạt Viên Mãn (100% lĩnh ngộ), có thể thức tỉnh Dị Hóa mang hiệu quả đặc biệt hoặc chiêu thức độc quyền.',
  },
  {
    id: 'cult_manual_slots',
    abbr: 'Chủ tu / Phụ tu / Bí thuật',
    fullName: 'Phân Loại Ô Công Pháp',
    category: 'cultivation',
    summary: 'Chủ tu là tâm pháp chính quyết định tốc độ tu luyện và căn cơ; Phụ tu hỗ trợ chỉ số & chiêu thức; Bí thuật cung cấp kỹ năng đặc biệt.',
  },
  {
    id: 'cult_dao_co',
    abbr: 'Nhân / Địa / Thiên Đạo',
    fullName: 'Ba Bậc Đạo Cơ Khi Đột Phá',
    category: 'cultivation',
    summary: 'Phẩm chất nền tảng khi đột phá đại cảnh giới. Thiên Đạo khó đạt nhất nhưng cộng chỉ số và tiềm lực mạnh nhất.',
  },

  // ---- Cảnh giới (10 đại cảnh giới đúng shortName thực tế trong game) ----
  {
    id: 'realm_cg',
    abbr: 'CG',
    fullName: 'Cảnh Giới',
    category: 'realms',
    summary: 'Mốc tu vi gồm 10 đại cảnh giới (từ 0 đến 9), mỗi đại cảnh giới có 9 tiểu cảnh giới.',
    example: 'Cần CG 2 nghĩa là tối thiểu đạt Kim Đan.',
  },
  {
    id: 'realm_lk',
    abbr: 'LK',
    fullName: 'Luyện Khí (CG 0)',
    category: 'realms',
    summary: 'Cảnh giới khởi đầu, bước đầu dẫn khí nhập thể. Phổ biến tại Đông Lâm Đại Châu.',
  },
  {
    id: 'realm_tc',
    abbr: 'TC',
    fullName: 'Trúc Cơ (CG 1)',
    category: 'realms',
    summary: 'Xây dựng đạo cơ đầu tiên (Nhân / Địa / Thiên), mở rộng thọ nguyên và ngự khí.',
  },
  {
    id: 'realm_kd',
    abbr: 'KĐ',
    fullName: 'Kim Đan (CG 2)',
    category: 'realms',
    summary: 'Ngưng tụ kim đan trong đan điền. Trần thông thường của Đông Lâm Đại Châu.',
  },
  {
    id: 'realm_na',
    abbr: 'NA',
    fullName: 'Nguyên Anh (CG 3)',
    category: 'realms',
    summary: 'Phá đan thành anh, thần thức cường đại. Phổ biến từ Bắc Huyền, Nam Viêm và Tây Kim.',
  },
  {
    id: 'realm_ht',
    abbr: 'HT',
    fullName: 'Hóa Thần (CG 4)',
    category: 'realms',
    summary: 'Nguyên anh hòa hợp thiên địa. Trần thông thường của Bắc Huyền Băng Vực.',
  },
  {
    id: 'realm_lh',
    abbr: 'LH',
    fullName: 'Luyện Hư (CG 5)',
    category: 'realms',
    summary: 'Luyện hóa hư không thành thực. Trần thông thường của Nam Viêm Hỏa Vực.',
  },
  {
    id: 'realm_hth',
    abbr: 'HTH',
    fullName: 'Hợp Thể (CG 6)',
    category: 'realms',
    summary: 'Thân thể và nguyên thần hợp nhất. Trần thông thường của Tây Kim Chiến Khư.',
  },
  {
    id: 'realm_dt',
    abbr: 'ĐT',
    fullName: 'Đại Thừa (CG 7)',
    category: 'realms',
    summary: 'Cảnh giới đỉnh phong phàm giới trước khi đón Thiên Kiếp phi thăng.',
  },
  {
    id: 'realm_dk',
    abbr: 'ĐK',
    fullName: 'Độ Kiếp (CG 8)',
    category: 'realms',
    summary: 'Chịu đựng thiên lôi rèn luyện tiên thể. Trần thông thường của Thương Hải Vô Biên.',
  },
  {
    id: 'realm_dtien',
    abbr: 'ĐTiên',
    fullName: 'Đăng Tiên (CG 9)',
    category: 'realms',
    summary: 'Cảnh giới tối cao hiện có, chuẩn bị bước vào Tiên Vực.',
  },

  // ---- Kinh tế / Tài nguyên ----
  {
    id: 'eco_lt',
    abbr: 'LT',
    fullName: 'Linh Thạch',
    category: 'economy',
    summary: 'Đơn vị tiền tệ chung của tu chân giới dùng mua vật phẩm tại phường thị, đấu giá, nghỉ khách điếm và truyền tống.',
    example: '45 LT nghĩa là bạn đang có 45 linh thạch.',
  },
  {
    id: 'eco_ch',
    abbr: 'CH',
    fullName: 'Cống Hiến Tông Môn / Cường Hóa Trang Bị',
    category: 'economy',
    summary: 'Trong Tông Môn, CH là điểm Cống Hiến dùng đổi đồ tại Tàng Bảo Các. Trên ô Trang bị, "+CH" báo hiệu vật phẩm có thể Cường Hóa.',
    example: 'Đổi · 120 CH tại Tàng Bảo Các.',
  },
  {
    id: 'eco_phuong_thi',
    abbr: 'Phường Thị',
    fullName: 'Chợ Giao Dịch Công Khai',
    category: 'economy',
    summary: 'Nơi mua bán vật phẩm thông dụng theo giới hạn phẩm cấp của từng đại châu (không bán vượt trần công pháp địa phương).',
  },
  {
    id: 'eco_tang_bao_cac',
    abbr: 'Tàng Bảo Các',
    fullName: 'Kho Đổi Thưởng Tông Môn',
    category: 'economy',
    summary: 'Nơi đệ tử dùng điểm Cống Hiến (CH) để đổi công pháp, đan dược và pháp bảo độc quyền theo bậc thân phận.',
  },

  // ---- Thế giới & Thời gian ----
  {
    id: 'world_npc',
    abbr: 'NPC',
    fullName: 'Tu Sĩ / Nhân Vật Trong Thế Giới',
    category: 'world',
    summary: 'Các nhân vật có trí nhớ, quan hệ, cảnh giới riêng, tự di chuyển, tu luyện và trao đổi vật phẩm cùng người chơi.',
  },
  {
    id: 'world_tp',
    abbr: 'TP',
    fullName: 'Truyền Tống Trận',
    category: 'world',
    summary: 'Địa điểm có trận pháp truyền tống giúp di chuyển nhanh giữa các vùng hoặc liên châu (tại đại thành thị).',
  },
  {
    id: 'world_d',
    abbr: 'd',
    fullName: 'Ngày Trong Game',
    category: 'world',
    summary: 'Đơn vị thời gian viết tắt trên các nút hành động và lịch bí cảnh.',
    example: '+1d nghĩa là tua nhanh đúng 1 ngày; Mở (12d) nghĩa là mở thêm 12 ngày.',
  },
  {
    id: 'world_72x',
    abbr: '1× – 72×',
    fullName: 'Tốc Độ Dòng Thời Gian Thế Giới',
    category: 'world',
    summary: 'Điều chỉnh tốc độ trôi của giờ thế giới (tối đa 72×, tương đương 5 phút đời thực bằng 1 ngày trong game).',
  },
  {
    id: 'world_cam_dia',
    abbr: 'Cấm Địa / Bí Cảnh',
    fullName: 'Khu Vực Nguy Hiểm Đặc Biệt',
    category: 'world',
    summary: 'Cấm địa thường ẩn chứa Boss hoặc ma vật vượt trần châu; Bí cảnh mở theo chu kỳ, chứa cơ duyên và truyền thừa hiếm.',
  },

  // ---- Vật phẩm & Chế tạo ----
  {
    id: 'item_grades',
    abbr: 'Phàm–Hoàng–Huyền–Địa–Thiên–Tiên',
    fullName: '6 Bậc Phẩm Cấp Vật Phẩm & Công Pháp',
    category: 'items',
    summary: 'Thứ tự hiếm và uy lực tăng dần: Phàm < Hoàng < Huyền < Địa < Thiên < Tiên. Mỗi đại châu có trần công pháp Phường Thị tương ứng.',
    example: 'Đông Lâm tối đa Hoàng; Thương Hải tối đa Thiên (Tiên chỉ rơi từ nguồn đặc biệt).',
  },
  {
    id: 'item_hop_thanh',
    abbr: 'Hợp Thành / Phân Giải',
    fullName: 'Chế Tác & Tái Chế Vật Phẩm',
    category: 'items',
    summary: 'Hợp thành gộp nhiều mảnh hoặc nguyên liệu cấp thấp thành phẩm cao hơn; Phân giải tách vật phẩm dư lấy nguyên liệu và linh thạch.',
  },
  {
    id: 'item_di_vat',
    abbr: 'Di Vật / Tàn Quyển',
    fullName: 'Cổ Vật & Mảnh Công Pháp',
    category: 'items',
    summary: 'Vật phẩm đặc biệt thu được từ di tích, bí cảnh hoặc Boss vượt cấp; thường dùng mở khóa cơ duyên hoặc ghép thành công pháp hoàn chỉnh.',
  },
];

export function filterGlossaryEntries(
  entries: GlossaryEntry[],
  category: GlossaryCategoryId,
  query: string
): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!q) return true;
    return (
      item.abbr.toLowerCase().includes(q) ||
      item.fullName.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      (item.example?.toLowerCase().includes(q) ?? false)
    );
  });
}
