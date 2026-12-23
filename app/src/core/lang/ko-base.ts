// Từ rất thường gặp trong truyện Hàn, chọn sẵn nghĩa hợp văn kể chuyện, và bảng trợ từ, vĩ tố.
import type { Pos } from './entry';

const SRC: Array<[Pos, string]> = [
  ['p', `누군가=ai đó;무언가=thứ gì đó;뭔가=thứ gì đó;아무도=không ai;여러분=mọi người;나=tôi/ta;저=tôi/em;너=ngươi/cậu/bạn;그=hắn/anh ấy/ông ấy;그녀=nàng/cô ấy/bà ấy;우리=chúng ta/chúng tôi;저희=chúng tôi;너희=các ngươi/các cậu;그들=bọn họ;그것=nó/cái đó;이것=cái này;저것=cái kia;당신=anh/ngươi/cô;그대=nàng/chàng/ngươi;자네=cậu/anh;자신=bản thân;자기=mình;누구=ai;무엇=cái gì;뭐=gì;아무=không ai/bất cứ ai;아무것=không gì;여기=đây;거기=đó;저기=đằng kia;어디=đâu;모두=tất cả;놈=tên/gã;녀석=thằng nhóc/tên đó;이놈=tên này;그놈=tên đó;얘=đứa này`],
  ['m', `아무=nào;아무런=bất kỳ;여러=nhiều;이=này;그=đó/ấy;저=kia;이런=như thế này;그런=như thế;저런=như thế kia;어떤=nào/một … nào đó;무슨=gì;모든=mọi/tất cả;다른=khác;새=mới;한=một;두=hai;세=ba;네=bốn;다섯=năm;여섯=sáu;일곱=bảy;여덟=tám;아홉=chín;열=mười;몇=mấy/vài;첫=đầu tiên;각=mỗi;온=cả`],
  ['n', `경험치=điểm kinh nghiệm;급=cấp;소식=tin tức;바닥=mặt sàn;고개=đầu;비=mưa;성=tòa thành/họ;책=sách;어둠=bóng tối;성문=cổng thành;노인=ông lão;쪽=phía;북쪽=phía bắc;남쪽=phía nam;동쪽=phía đông;서쪽=phía tây;꿈=giấc mơ;마=ma;물=nước;불=lửa;바람=gió;빛=ánh sáng;그림자=cái bóng;소리=âm thanh;숨=hơi thở;입=miệng;귀=tai;코=mũi;가슴=ngực;등=lưng;어깨=vai;표정=vẻ mặt;시선=ánh mắt;대답=câu trả lời;질문=câu hỏi;이유=lý do;때문=vì;정도=mức;번=lần;명=người;년=năm;살=tuổi;개=cái;마리=con;분=phút;층=tầng;전투=trận chiến;전쟁=chiến tranh;군대=quân đội;마을=ngôi làng;도시=thành phố;숲=khu rừng;산=núi;강=sông;바다=biển;것=điều/thứ;거=điều/thứ;게=điều;때=lúc/khi;수=cách;곳=nơi;중=trong lúc;후=sau;뒤=phía sau/sau;전=trước;앞=trước;위=trên;아래=dưới;옆=bên cạnh;속=trong;안=trong;밖=ngoài;사이=giữa;동안=trong lúc;순간=khoảnh khắc;말=lời/lời nói;일=việc/chuyện;사람=người;남자=người đàn ông;여자=người phụ nữ;아이=đứa trẻ;소년=thiếu niên;소녀=thiếu nữ;친구=bạn;아버지=cha;어머니=mẹ;형=anh;누나=chị;오빠=anh;언니=chị;동생=em;아들=con trai;딸=con gái;눈=mắt/tuyết;손=tay;발=chân;얼굴=khuôn mặt;머리=đầu/tóc;목소리=giọng nói;몸=cơ thể;마음=lòng/tâm trạng;생각=suy nghĩ;이름=tên;집=nhà;방=phòng;문=cửa;길=đường;하늘=bầu trời;땅=mặt đất;세상=thế gian/thế giới;세계=thế giới;시간=thời gian;오늘=hôm nay;내일=ngày mai;어제=hôm qua;밤=đêm;아침=buổi sáng;피=máu;죽음=cái chết;힘=sức mạnh;검=kiếm;칼=đao/dao;창=thương/cửa sổ;방패=khiên;활=cung;기사=kỵ sĩ;기사단=kỵ sĩ đoàn;마법=ma pháp;마법사=pháp sư;마나=mana;마력=ma lực;마왕=Ma Vương;마족=Ma tộc;마물=ma vật;용=rồng;드래곤=rồng;용사=dũng sĩ;성녀=thánh nữ;신=thần;왕=vua;왕국=vương quốc;제국=đế quốc;황제=hoàng đế;황후=hoàng hậu;황자=hoàng tử;황녀=hoàng nữ;황태자=hoàng thái tử;공주=công chúa;왕자=vương tử;공작=công tước;후작=hầu tước;백작=bá tước;자작=tử tước;남작=nam tước;영애=tiểu thư;영주=lãnh chúa;하녀=hầu gái;집사=quản gia;병사=binh sĩ;적=kẻ địch;괴물=quái vật;몬스터=quái vật;던전=hầm ngục;게이트=cổng;탑=tháp;헌터=thợ săn;길드=công hội;길드장=hội trưởng;각성=thức tỉnh;각성자=người thức tỉnh;스킬=kỹ năng;레벨=cấp độ;등급=cấp bậc;스탯=chỉ số;상태창=bảng trạng thái;시스템=hệ thống;플레이어=người chơi;퀘스트=nhiệm vụ;아이템=vật phẩm;인벤토리=túi đồ;포션=thuốc;보스=trùm;회귀=hồi quy;회귀자=người hồi quy;빙의=nhập xác;환생=chuyển sinh;악녀=ác nữ;악당=kẻ ác;주인공=nhân vật chính;무공=võ công;무림=võ lâm;무림맹=võ lâm minh;강호=giang hồ;문파=môn phái;장문인=chưởng môn;사부=sư phụ;스승=sư phụ;제자=đệ tử;사형=sư huynh;사제=sư đệ;사매=sư muội;내공=nội công;내력=nội lực;단전=đan điền;고수=cao thủ;검술=kiếm thuật;검법=kiếm pháp;검기=kiếm khí;기운=khí tức/luồng khí;살기=sát khí;마교=Ma giáo;천마=Thiên Ma;정파=chính phái;사파=tà phái;대사형=đại sư huynh;소설=tiểu thuyết;선생=thầy/tiên sinh;대장=đội trưởng`],
  ['v', `끝내다=kết thúc;읽다=đọc;배우다=học;내리다=rơi/xuống;흔들리다=rung chuyển;모이다=tập hợp;도망가다=bỏ chạy;도망치다=bỏ chạy;쉬다=thở/nghỉ;획득하다=giành được;걱정하다=lo lắng;놀라다=giật mình;하다=làm;되다=trở thành/được;있다=có/ở;없다=không có;가다=đi;오다=đến;보다=nhìn/xem;말하다=nói;듣다=nghe;알다=biết;모르다=không biết;생각하다=nghĩ;느끼다=cảm thấy;먹다=ăn;마시다=uống;자다=ngủ;죽다=chết;죽이다=giết;살다=sống;싸우다=chiến đấu;만나다=gặp;묻다=hỏi;대답하다=trả lời;웃다=cười;울다=khóc;외치다=hét lên;소리치다=hét lên;속삭이다=thì thầm;중얼거리다=lẩm bẩm;서다=đứng;앉다=ngồi;걷다=bước đi;뛰다=chạy/nhảy;달리다=chạy;들다=cầm/nhấc;잡다=nắm lấy/bắt;놓다=đặt/buông;뽑다=rút ra;휘두르다=vung;베다=chém;찌르다=đâm;막다=chặn;피하다=né;던지다=ném;쏘다=bắn;열다=mở;닫다=đóng;나오다=đi ra/xuất hiện;나가다=ra ngoài;들어가다=đi vào;들어오다=bước vào;돌아오다=trở về;돌아가다=quay về;일어나다=đứng dậy/xảy ra;떨어지다=rơi;사라지다=biến mất;나타나다=xuất hiện;바라보다=nhìn/ngắm;쳐다보다=nhìn chằm chằm;돌아보다=ngoái lại;끄덕이다=gật;젓다=lắc;내밀다=chìa ra;주다=cho;받다=nhận;쓰다=dùng/viết/đội;만들다=làm ra;시작하다=bắt đầu;끝나다=kết thúc;기다리다=chờ;찾다=tìm;믿다=tin;사랑하다=yêu;부르다=gọi;지키다=bảo vệ;구하다=cứu;공격하다=tấn công;물러나다=lùi lại;다가오다=tiến lại gần;다가가다=tiến lại gần;멈추다=dừng lại;열리다=mở ra;보이다=trông thấy/có vẻ;들리다=vang lên/nghe thấy;떠나다=rời đi;놀라다=giật mình;감다=nhắm/quấn;뜨다=mở mắt/nổi lên;원하다=muốn;이기다=thắng;지다=thua;타다=cưỡi/cháy;흘리다=chảy/đổ;차다=đá/đeo;잃다=mất;얻다=có được;남다=còn lại`],
  ['a', `같다=giống/như;싶다=muốn;아니다=không phải;좋다=tốt;싫다=ghét;크다=lớn;작다=nhỏ;많다=nhiều;적다=ít;강하다=mạnh;약하다=yếu;높다=cao;낮다=thấp;길다=dài;짧다=ngắn;깊다=sâu;무겁다=nặng;가볍다=nhẹ;차갑다=lạnh lẽo;춥다=lạnh;뜨겁다=nóng;따뜻하다=ấm áp;어둡다=tối;밝다=sáng;검다=đen;하얗다=trắng;붉다=đỏ;푸르다=xanh;아름답다=xinh đẹp;예쁘다=xinh đẹp;늙다=già;젊다=trẻ;낡다=cũ kỹ;오래되다=lâu đời;무섭다=đáng sợ;두렵다=sợ hãi;아프다=đau;이상하다=kỳ lạ;조용하다=yên tĩnh;그렇다=như vậy;이렇다=như thế này;어떻다=thế nào;괜찮다=ổn;미안하다=xin lỗi;필요하다=cần;완벽하다=hoàn hảo`],
  ['d', `안=không;못=không thể;더=hơn/thêm;다=hết/tất cả;또=lại;다시=lại;잘=giỏi/tốt;왜=tại sao;너무=quá;아주=rất;매우=rất;정말=thật sự;진짜=thật;가장=nhất;제일=nhất;지금=bây giờ;이제=giờ;아직=vẫn/chưa;이미=đã;벌써=đã;곧=sắp/ngay;바로=ngay;함께=cùng nhau;같이=cùng nhau;혼자=một mình;그냥=cứ;천천히=chậm rãi;갑자기=đột nhiên;마침내=cuối cùng;결국=rốt cuộc;조금=một chút;좀=một chút/làm ơn;많이=nhiều;어떻게=làm sao;언제=khi nào;그때=lúc đó;항상=luôn luôn;언제나=luôn luôn;절대=tuyệt đối;역시=quả nhiên;아마=có lẽ;먼저=trước;오직=chỉ;이렇게=như thế này;그렇게=như thế;조용히=lặng lẽ;빨리=nhanh;계속=tiếp tục`],
  ['c', `그리고=và;하지만=nhưng;그러나=nhưng;그런데=nhưng/thế mà;그래서=vì vậy;그러니까=vì thế;그러자=thế là;그래도=dù vậy;그러면=vậy thì;그럼=vậy thì;또는=hoặc;혹은=hoặc;즉=tức là;왜냐하면=bởi vì;만약=nếu`],
  ['i', `네=vâng;예=vâng;응=ừ;아니=không;아니요=không;아=a;어=ơ;음=ừm;자=nào;야=này;그래=được/ừ;젠장=chết tiệt;제발=làm ơn;안녕=chào`],
];

export const KO_BASE = new Map<string, Array<{ pos: Pos; vi: string[] }>>();
for (const [pos, list] of SRC)
  for (const item of list.split(';')) {
    const eq = item.indexOf('=');
    const key = item.slice(0, eq).trim();
    const cur = KO_BASE.get(key) ?? KO_BASE.set(key, []).get(key)!;
    if (!cur.some((e) => e.pos === pos)) cur.push({ pos, vi: item.slice(eq + 1).split('/') });
  }

/** Dạng rút gọn hay gặp của đại từ: [đại từ, trợ từ]. */
export const KO_SHORT: Record<string, [string, string]> = {
  난: ['나', '는'], 날: ['나', '를'], 내: ['나', '의'], 내가: ['나', '가'], 나의: ['나', '의'], 넌: ['너', '는'], 널: ['너', '를'], 네가: ['너', '가'], 니가: ['너', '가'], 전: ['저', '는'], 제: ['저', '의'], 제가: ['저', '가'],
  내게: ['나', '에게'], 네게: ['너', '에게'], 제게: ['저', '에게'], 이게: ['이것', '이'], 그게: ['그것', '이'], 저게: ['저것', '이'], 이건: ['이것', '은'], 그건: ['그것', '은'], 저건: ['저것', '은'], 이걸: ['이것', '을'], 그걸: ['그것', '을'], 뭘: ['무엇', '을'], 뭐가: ['무엇', '이'], 누가: ['누구', '가'], 누굴: ['누구', '를'], 것은: ['것', '은'], 건: ['것', '은'], 걸: ['것', '을'], 게: ['것', '이'],
};

/** Dạng 아/어 bất quy tắc mà cách viết trùng với động từ khác: 물어 là 묻다 (hỏi). */
export const KO_IRREGULAR: Record<string, string> = { 물어: '묻다', 걸어: '걷다', 들어: '듣다' };

export type Case = 'subj' | 'obj' | 'obl' | 'gen' | 'and' | 'adv' | 'none';
/** Trợ từ: [vai trong câu, chữ đứng trước, chữ đứng sau]. */
export const KO_PARTICLES: Record<string, [Case, string, string?]> = {
  은: ['subj', ''], 는: ['subj', ''], 이: ['subj', ''], 가: ['subj', ''], 께서: ['subj', ''], 께서는: ['subj', ''], 을: ['obj', ''], 를: ['obj', ''],
  의: ['gen', 'của'], 에: ['obl', 'ở'], 에는: ['obl', 'ở'], 에도: ['obl', 'cả ở'], 에만: ['obl', 'chỉ ở'], 에게: ['obl', 'cho'], 에게는: ['obl', 'với'], 에게도: ['obl', 'cả với'], 한테: ['obl', 'cho'], 께: ['obl', 'cho'], 에게서: ['obl', 'từ'], 한테서: ['obl', 'từ'],
  에서: ['obl', 'ở'], 에서는: ['obl', 'ở'], 에서도: ['obl', 'cả ở'], 로: ['obl', 'bằng'], 으로: ['obl', 'bằng'], 로는: ['obl', 'bằng'], 으로는: ['obl', 'bằng'], 로부터: ['obl', 'từ'], 으로부터: ['obl', 'từ'], 로서: ['obl', 'với tư cách'], 으로서: ['obl', 'với tư cách'],
  와: ['and', ''], 과: ['and', ''], 랑: ['and', ''], 이랑: ['and', ''], 하고: ['and', ''], 와의: ['gen', 'với'], 과의: ['gen', 'với'],
  도: ['subj', 'cả', 'cũng'], 만: ['subj', 'chỉ'], 만이: ['subj', 'chỉ'], 만은: ['subj', 'chỉ riêng'], 까지: ['obl', 'đến'], 까지도: ['subj', 'thậm chí'], 부터: ['adv', 'từ'], 보다: ['obl', 'hơn'], 보다도: ['obl', 'hơn cả'], 처럼: ['obl', 'như'], 같이: ['obl', 'như'], 마저: ['subj', 'ngay cả'], 조차: ['subj', 'ngay cả'], 마다: ['adv', 'mỗi'], 이나: ['subj', '', 'hay'], 나: ['subj', '', 'hay'], 대로: ['obl', 'theo'], 밖에: ['obj', 'chỉ'], 이여: ['subj', ''], 이야말로: ['subj', 'chính'], 야말로: ['subj', 'chính'], 이라도: ['subj', 'dù là'], 라도: ['subj', 'dù là'], 이란: ['subj', ''], 란: ['subj', ''], 아: ['none', ''], 야: ['none', ''], 씨: ['none', ''], 님: ['none', ''],
};

/** f kết câu · c nối câu · m định ngữ · n danh hoá · d trạng ngữ · g phủ định (지 …) · i nguyên thể 아/어 · a phải (어야) */
export type EndType = 'f' | 'c' | 'm' | 'n' | 'd' | 'g' | 'i' | 'a';
/** Vĩ tố: [loại, dạng cách nhau bằng dấu cách, chữ trước mệnh đề, chữ sau]. ᆫ ᆯ ᆸ ᆷ là phụ âm cuối dính vào âm tiết trước. */
export const KO_ENDINGS: Array<[EndType, string, string?, string?]> = [
  ['f', '다 ᆫ다 는다 습니다 ᆸ니다 어요 아요 여요 요 지요 죠 네 네요 군 군요 는군 는군요 구나 는구나 어라 아라 여라 거라 라 으라 세요 으세요 십시오 으십시오 시오 마 으마 ᆯ게 을게 ᆯ게요 을게요 ᆯ걸 을걸 거든 거든요 잖아 잖아요 단다 는단다 더라 ᆫ데요 는데요 은데요 노라 도다 으리라 리라 소 오'],
  ['f', 'ᆯ까 을까 ᆯ까요 을까요 습니까 ᆸ니까 냐 느냐 으냐 니 나 나요 ᆫ가 은가 는가 ᆫ가요 은가요 는가요 ᆫ지 은지 는지 ᆯ지 을지 던가 ᆯ래 을래 ᆯ래요 을래요 려나'],
  ['c', '고 고는 고서 며 으며', '', 'và'],
  ['c', '면서 으면서', 'vừa'],
  ['c', '지만', '', 'nhưng'],
  ['c', 'ᆫ데 은데 는데 던데 건만 으나', '', 'nhưng'],
  ['c', '면 으면 다면 ᆫ다면 는다면 라면', 'nếu'],
  ['c', '어서 아서 여서 서', '', 'rồi'],
  ['c', '니까 으니까 므로 으므로 기에', 'vì'],
  ['c', '니 으니 자 더니', '', 'thì'],
  ['c', '도록 러 으러 고자', 'để'],
  ['c', '려고 으려고 려 으려', 'định'],
  ['c', '려면 으려면', 'nếu muốn'],
  ['c', '자마자', 'ngay khi'],
  ['c', '거나 든지 든', '', 'hoặc'],
  ['c', '다가 다', 'đang'],
  ['c', '느라 느라고', 'vì mải'],
  ['c', '어도 아도 여도 도 더라도 ᆯ지라도 을지라도', 'dù'],
  ['c', '다고 ᆫ다고 는다고 라고 으라고 자고 냐고 느냐고 다며 라며'],
  ['a', '어야 아야 여야 야 어야만 아야만 여야만 야만', 'phải'],
  ['m', '는 ᆫ 은 ᆯ 을 던 다는 ᆫ다는 는다는 라는 으라는 자는'],
  ['n', '기 음 ᆷ', 'việc'],
  ['d', '게 게도 듯 듯이'],
  ['g', '지 지는 지도 지를 진'],
  ['i', '어 아 여'],
];
