# Trúc — Tiếng Trung mỗi ngày

PWA học **300 câu tiếng Trung thực dụng** (50 ngày × 6 câu/ngày) theo cách **phiên âm bồi**: mỗi câu có chữ Hán giản thể, pinyin có dấu, phiên âm bồi và nghĩa tiếng Việt. Có lộ trình 50 ngày, 12 đoạn hội thoại **đọc nhại**, Sổ tay nhắc lại theo kiểu lặp ngắt quãng, gia sư AI **Tiểu Trúc** và giọng đọc tiếng Trung (Gemini, Piper offline miễn phí, giọng hệ thống, Google Dịch).

- Bộ câu: **25 nhóm × 12 câu = 300 câu**, chia đều mỗi nhóm 2 ngày — chào hỏi, làm quen, cảm ơn & xin lỗi, số đếm, thời gian, tiền & giá cả, mua sắm, ăn uống, đi lại, công việc hằng ngày, đội nhóm & giao việc, lương & ngày công, xin nghỉ & ốm, gia đình, sức khoẻ, nhà cửa & thuê phòng, điện thoại & hẹn gặp, ngân hàng & chuyển tiền, đặt hàng & giao hàng, hợp đồng & giấy tờ, cảm xúc & động viên, thời tiết & mùa vụ, du lịch & khách sạn, khẩn cấp & an toàn, học tập & tiếng Trung.
- Mọi câu đều đủ 4 dòng: **chữ Hán → pinyin → phiên âm bồi → nghĩa tiếng Việt** (thứ tự hiển thị trong thẻ: nghĩa, bồi, chữ Hán, pinyin).
- Phiên âm bồi viết theo giọng người Việt, ví dụ: 你好！→ `nỉ hảo` · 谢谢 → `xiệ xiệ` · 多少钱？→ `tuô shao chiền`.

## Đường dẫn

- Bản chạy trên điện thoại (HTTPS, cài được PWA, dùng đủ tính năng offline): https://tonyhunggemini.github.io/truc-chinese/
- Kho mã nguồn: https://github.com/TonyHungGemini/truc-chinese (nhánh `main`, GitHub Pages phục vụ thẳng từ thư mục gốc).
- Chạy thử trên máy: http://127.0.0.1:4178/ (cổng mặc định trong `server.mjs`).
- Toàn bộ đường dẫn trong app đều là đường dẫn tương đối (`./`), nên chạy được ở thư mục con của GitHub Pages (`/truc-chinese/`).

## Tính năng chính

1. **Hôm nay** — mỗi ngày một buổi học 6 câu mới, gồm các bước:
   - **Làm quen**: lật thẻ xem phiên âm bồi, chữ Hán, pinyin, nghĩa; nghe đọc; đánh dấu “Thuộc rồi” / “Chưa thuộc”.
   - **Nghe & chọn nghĩa**: nghe câu tiếng Trung rồi chọn nghĩa tiếng Việt đúng (3 lựa chọn); trả lời xong hiện ngay phiên âm bồi, chữ Hán và pinyin của câu đúng.
   - **Nhại theo**: nghe mẫu rồi nhại; có thể bấm micro để máy so khớp (trình duyệt hỗ trợ nhận giọng nói), hoặc tự đánh dấu “Đã nhại xong”.
   - **Gặp lại**: ôn nhanh các câu đến hạn trong ngày (nếu có).
   - **Sổ tay**: chọn câu muốn giữ lại để Trúc nhắc gặp lại sau 1, 3, 7, 14… ngày.
   - Có thể hiện thẻ **Hỏi Tiểu Trúc về câu này** ngay trong bước Làm quen.
2. **Lộ trình** — 50 ngày, lọc theo 25 nhóm câu, mở chi tiết từng ngày để xem trước 6 câu, ôn nhanh: đến hạn / câu chưa thuộc / trộn nhanh 12 câu.
3. **Đọc nhại** — 12 đoạn hội thoại dài (6 đoạn **Công việc**, 6 đoạn **Đời sống**), ghép từ các câu trong bộ 300 câu và vài câu nối ngắn, lọc theo chủ đề:
   - **Đọc đoạn**: nghe cả đoạn hoặc nghe chậm; chạm từng dòng để nghe lại; bật **Ẩn chữ** để luyện tai (chạm để hiện chữ); mỗi dòng hiện nghĩa, phiên âm bồi, chữ Hán và pinyin.
   - **Nhại theo từng câu**: nghe câu mẫu, nghe chậm, nói theo và bấm micro để máy chấm thử; lưu câu hay vào Sổ tay (đánh dấu “Từ đoạn đọc”).
   - Đọc xong một đoạn được đánh dấu **Đã đọc** (không tính thay buổi học của ngày, không làm mất chuỗi ngày).
   - Cuối trang có phần **Nguồn tham khảo** ghi rõ các tài liệu đã dùng để biên soạn.
4. **Sổ tay** — mọi câu đã lưu + câu Tiểu Trúc gợi ý + câu lưu từ đoạn đọc; tìm kiếm theo nghĩa tiếng Việt (có/không dấu), chữ Hán, pinyin hoặc phiên âm bồi; lọc đã lưu / đến hạn / chưa thuộc / tất cả.
5. **Gia sư (Tiểu Trúc)** — cần khoá Gemini miễn phí (lấy tại https://aistudio.google.com/apikey):
   - **Trò chuyện**: 5 cảnh (Tán gẫu, Giao việc trong vườn, Lương & hợp đồng, Đi chợ, Hỏi nghĩa); Tiểu Trúc trả lời theo định dạng 4 dòng `Hán:` / `Pinyin:` / `Bồi:` / `Nghĩa:`.
   - **Tình huống AI**: tạo hội thoại thực dụng cho 6 tình huống (chào hỏi, nhận việc trong vườn, hỏi lương & ngày công, xin nghỉ vì ốm, đi chợ mua đồ, chỉ đường & đi lại); mỗi tình huống có phiên âm bồi, pinyin, nghĩa và 3 câu chính; lưu cả tình huống vào Sổ tay được.
   - **Hỏi Tiểu Trúc về câu này**: giải thích từng phần, khi nào dùng, câu tương tự, mẹo nhớ.
   - Không có khoá, mọi phần học offline vẫn dùng đủ.
6. **Hành trình** — vườn sen lớn dần theo chuỗi ngày học, thống kê 14 ngày qua, 6 chỉ số (chuỗi hiện tại, kỷ lục, câu đã thuộc, cần ôn lại, thời gian học, ngày đã học), tiến độ theo 25 chủ đề, lời nhắn mỗi ngày.
7. **Cài đặt** — khoá Gemini, mô hình AI (mặc định `gemini-flash-latest`), giọng đọc Gemini (30 giọng nam/nữ, mặc định **Sulafat**), tốc độ đọc, giọng tiếng Trung trong máy, **giọng tiếng Trung offline miễn phí** (tải một lần ~63 MB), tên & mục tiêu, sao lưu / nhập dữ liệu, cài vào màn hình chính, xoá dữ liệu học.

## Giọng đọc tiếng Trung

Thứ tự ưu tiên khi bấm loa:

1. **Giọng Piper offline** nếu bạn đã chọn tay giọng `piper:zh_CN-huayan-medium` trong danh sách giọng.
2. **Giọng Gemini TTS** (khi đã có khoá AI) — 30 giọng con người của Gemini 3.8 Flash TTS (nam/nữ), mặc định **Sulafat** (ấm áp, gần gũi).
   - Trong 12 đoạn đọc nhại, cả đoạn được đọc trong **một lượt hai giọng** (giọng bạn chọn cho vai chính + một giọng khác cho vai còn lại, ví dụ Sulafat & Orus) nên hai nhân vật tách nhau rõ và giọng không bị đổi giữa các câu.
   - Bấm từng dòng hoặc nghe chậm: âm thanh đã lưu được phát lại; dòng mới dùng đúng giọng của nhân vật nói dòng đó.
   - Âm thanh lưu vào Cache Storage (`truc-tts-v1`, khoá theo mô hình + giọng + nội dung) để nghe lại không tốn lượt và không trộn giọng cũ.
   - Lượt miễn phí của Gemini tính **theo mô hình** (`gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`) và dùng chung cho cả 30 giọng; Trúc tự thử mô hình còn lượt trước. Ngay dưới ô chọn giọng có bảng trạng thái từng mô hình và nút **Kiểm tra lượt còn lại** (gửi một câu chào ngắn tới từng mô hình; câu đó được lưu cache nên không phí). Trạng thái lưu trong `localStorage` (`truc_tts_quota_v1`) theo ngày, tự đặt lại sang ngày mới.
3. **Giọng Piper offline đã tải** (miễn phí, không giới hạn lượt) — bật trong **Cài đặt → Nghe & phát âm → Tải giọng offline (~63 MB)**.
   - Mô hình Piper **`zh_CN-huayan-medium`** (giọng nữ tiếng Trung phổ thông, nguồn mở, xem `MODEL_CARD` của mô hình) chạy ngay trong trình duyệt bằng **onnxruntime-web** (WebAssembly, 1 luồng) trong Web Worker; phần tách âm dùng **espeak-ng** (bản `phonemize` wasm).
   - Tải một lần (ưu tiên `diffusionstudio/piper-voices`, dự phòng `rhasspy/piper-voices` trên Hugging Face), lưu trong Cache Storage (`truc-piper-v1`); sau đó đọc được **cả khi không có mạng** và **không cần khoá Gemini**.
   - **Dùng cho Đọc nhại**: khi đã tải giọng offline, mục Đọc nhại (Nghe cả đoạn, Nghe chậm, chạm từng dòng, Nhại theo) ưu tiên giọng offline để không tốn lượt Gemini — đổi được bằng nút **“Đang bật: Đọc nhại dùng giọng offline”** trong Cài đặt (mặc định bật).
   - Khi giọng Gemini hết lượt trong ngày (hoặc chưa có khoá), Trúc tự chuyển sang giọng offline trong khoảng 10 phút trước khi thử lại Gemini; câu đã đọc lưu lại thành WAV nên nghe lại không phải tổng hợp lại.
   - Vì sao khoá Gemini hết lượt nhanh: lượt miễn phí TTS chỉ ~10 lượt/ngày/mô hình (2 mô hình ≈ 20 lượt), và mỗi lần bấm nghe một câu/dòng là 1 lượt; một đoạn 10–15 dòng có thể hết sạch lượt trong ngày. Với giọng offline bật cho Đọc nhại, các thao tác đó không tốn lượt nữa.
   - Chỉ có một giọng nữ: các đoạn đọc nhại offline dùng chung một giọng; chất lượng thấp hơn Gemini (đọc rõ, hơi máy) nhưng đủ nghe để học và nhại. Trên máy chưa tải giọng offline, mục Đọc nhại vẫn dùng Gemini (hoặc giọng dự phòng) bình thường.
4. **Giọng tiếng Trung của máy** (Web Speech `zh-CN`, tự chọn giọng tốt nhất nếu máy có nhiều giọng) nếu thiết bị có cài.
5. **Giọng Google Dịch** (cần mạng) khi không có ba cách trên.

Nguồn mở dùng cho giọng offline: mô hình Piper `zh_CN-huayan-medium` (Hugging Face `rhasspy/piper-voices` và bản sao `diffusionstudio/piper-voices`), runtime `onnxruntime-web` (`https://github.com/microsoft/onnxruntime`), `piper-phonemize`/espeak-ng. Tệp giấy phép và ghi công nằm trong `tts/piper/LICENSES.md`.

## Dữ liệu

- Dữ liệu học lưu trong `localStorage` của trình duyệt với khoá `truc_state_v1` (tiến độ ngày, SRS từng câu, Sổ tay, tình huống AI, lịch sử trò chuyện, cài đặt).
- Trúc là ứng dụng mới: **không đọc hay chuyển dữ liệu** từ app Mầm hay Sala; hai app đó dùng khoá lưu riêng nên dữ liệu của chúng còn nguyên.
- Nút **Xuất sao lưu** tải tệp `truc-sao-luu-YYYY-MM-DD.json` (không gồm khoá Gemini). **Nhập bản sao lưu** đọc tệp đó để khôi phục; tệp không phải bản sao lưu của Trúc sẽ báo lỗi.
- Nút **Xoá dữ liệu học trên máy này** giữ lại khoá AI và giọng đọc, chỉ xoá tiến độ, thẻ, Sổ tay, tình huống, lịch sử trò chuyện.
- Khoá Gemini chỉ nằm trong máy bạn, không gửi đi đâu khác ngoài Google.

## Cài lên điện thoại bằng mã QR

- Quét mã QR trong `qr-tai-app.png` bằng camera điện thoại → mở https://tonyhunggemini.github.io/truc-chinese/ (HTTPS nên có đủ service worker, cài được như app, tải được giọng Piper và dùng khi không có mạng).
- **Android (Chrome)**: mở trang → trình đơn ⋮ → **Cài đặt ứng dụng** / **Thêm vào màn hình chính** (hoặc nút **Cài Trúc vào màn hình chính** trong Cài đặt của app).
- **iPhone (Safari)**: mở trang → nút Chia sẻ → **Thêm vào MH chính**.
- Sau khi mở lần đầu, app tự lưu giao diện + 300 câu vào máy; muốn có giọng đọc offline thì vào **Cài đặt → Nghe & phát âm → Tải giọng offline (~63 MB)** một lần khi đang có Wi-Fi.
- Mở tạm qua mạng LAN khi không có mạng ngoài: `npm start` lắng nghe trên mọi giao diện mạng và in kèm địa chỉ LAN (ví dụ `http://192.168.x.x:4178/`); trang `http://` LAN vẫn học online được nhưng trình duyệt không bật service worker nên không cài được PWA, không dùng được giọng Piper/micro.

## Cài như ứng dụng (PWA)

- Điện thoại: mở trang → trình đơn trình duyệt → **Thêm vào màn hình chính**.
- Máy tính (Chrome/Edge): biểu tượng cài đặt trên thanh địa chỉ, hoặc **Cài đặt → Cài Trúc vào màn hình chính**.
- Service worker (`sw.js`, phiên bản cache `truc-v1`) lưu sẵn toàn bộ giao diện, bộ câu và bộ máy Piper để mở nhanh / xem được khi mạng yếu; phần gọi AI, giọng Gemini và giọng Google Dịch cần mạng. Giọng Piper đã tải và Đọc nhại offline dùng được khi không có mạng.
- Biểu tượng: cây trúc (SVG `icons/icon.svg`, PNG 192/512, apple-touch-icon 180).

## Chạy thử & kiểm thử

Yêu cầu: Node.js 22+ (không cần cài thêm gói nào).

```bash
# Chạy máy chủ tĩnh tại http://127.0.0.1:4178/
npm start
# hoặc đổi cổng nếu bận: PORT=8080 npm start

# Chạy 92 bài kiểm thử đơn vị
npm test
```

Kiểm tra nhanh trước khi phát hành:

1. `npm test` — tất cả xanh.
2. Mở `http://127.0.0.1:4178/` trên trình duyệt, hoàn tất 4 bước đầu vào, học thử một ngày (Làm quen → Nghe & chọn → Nhại theo → Sổ tay → Xong), mở thử một đoạn Đọc nhại.
3. Mở DevTools → Application → kiểm tra `manifest.webmanifest`, service worker, `truc_state_v1`; sau khi tải giọng offline thì có thêm `truc-piper-v1`.
4. Nếu muốn thử giọng offline: Cài đặt → Nghe & phát âm → **Tải giọng offline (~63 MB)** → **Nghe thử** (cần mạng cho lần tải đầu tiên).

## Cấu trúc thư mục

```
index.html              Khung trang (chỉ có cấu trúc, không chứa dữ liệu câu)
styles.css              Giao diện "Trúc" (giấy kem, chàm, vàng trúc), có chế độ tối
app.js                  Điều khiển giao diện, buổi học, giọng đọc, cài đặt
js/sentences.data.js    300 câu { vi, p, h (chữ Hán), py (pinyin), g (nhóm) }
js/passages.data.js     12 đoạn hội thoại đọc nhại (ghép câu theo idx + câu nối)
js/content.js           Chia ngày, 25 nhóm câu, cấp độ, cảnh trò chuyện, tình huống, đoạn đọc nhại, nguồn tham khảo
js/text.js              Tìm kiếm không dấu, so khớp phát âm, chuẩn hoá chữ Hán, ngày tháng
js/store.js             Lưu trữ, SRS, thống kê, sao lưu
js/ai.js                Gọi Gemini: trò chuyện, tình huống, giải thích câu
js/tts.js               Gemini TTS → WAV (đơn giọng & hội thoại 2 giọng), hạn mức lượt
js/piper-voices.js      Danh sách giọng Piper, đường dẫn mô hình, chọn nguồn giọng theo thứ tự ưu tiên
js/piper.js             Cầu nối app ↔ worker giọng Piper, kiểm tra giọng đã tải
js/piper.worker.js      Worker chạy Piper ONNX + espeak-ng phonemize bằng onnxruntime-web (wasm)
js/speech.js            Web Speech + giọng Google Dịch dự phòng, nhận giọng nói
js/quiz.js              Tạo câu hỏi nghe & chọn, chọn câu nhại, chọn câu ôn
js/icons.js             Bộ biểu tượng SVG nét mảnh (logo cây trúc)
tts/piper/              ort.wasm.min.js, ort-wasm-simd.wasm, phonemize.js, piper_phonemize.wasm/.data, LICENSES.md
sw.js                   Service worker (truc-v1, truc-tts-v1, truc-piper-v1)
manifest.webmanifest    Khai báo PWA
server.mjs              Máy chủ tĩnh để chạy thử (mặc định cổng 4178, phục vụ .wasm/.data/.onnx)
icons/                  icon.svg, icon-192.png, icon-512.png, apple-touch-icon.png
qr-tai-app.png          Mã QR cài app trên điện thoại (trỏ tới bản GitHub Pages)
tests/                  92 bài kiểm thử (node --test): content, text, ai, store, tts, piper
HUONG-DAN.md            Hướng dẫn này
```

## Nguồn tham khảo

Chủ đề và cách diễn đạt được biên soạn theo khung các nguồn dạy tiếng Trung uy tín (cũng hiển thị trong app ở trang **Đọc nhại**):

- **Chinese Grammar Wiki** — AllSet Learning: https://resources.allsetlearning.com/chinese/grammar/
- **HSK Standard Course** — Beijing Language and Culture University Press (BLCUP): https://www.blcup.com/
- **ChineseClass101** — Innovative Language: https://www.chineseclass101.com/
- **Live Lingua — Chinese courses** — Live Lingua: https://www.livelingua.com/courses/chinese

## Ghi công

- Ý tưởng & biên soạn: **Nguyễn Việt Hùng** · Góp ý: studio.geminix2@gmail.com
- **Trúc — Tiếng Trung mỗi ngày · Bản 1.0 · Tony Studio**
- Học hỏi cách làm từ hai app trước (Mầm — tiếng Anh, Sala — tiếng Khmer): cùng kiểu PWA tĩnh một trang, không cần máy chủ riêng, lộ trình ngắn mỗi ngày, đọc nhại, Sổ tay lặp ngắt quãng và giọng offline Piper chạy trong trình duyệt.

## Phát hành lên GitHub Pages

- Kho: `https://github.com/TonyHungGemini/truc-chinese` (nhánh `main`, công khai). GitHub Pages phục vụ thẳng từ thư mục gốc: https://tonyhunggemini.github.io/truc-chinese/
- App là tệp tĩnh, không có bước build: sửa tệp xong thì `git add` → `git commit` → `git push origin main`; Pages tự cập nhật sau khoảng 1–4 phút.
- Đổi giao diện/tệp trong `SHELL` của service worker thì nâng `VERSION` trong `sw.js` (ví dụ `truc-v2`) để người đã cài nhận bản mới.
- Không đưa mã QR LAN (có địa chỉ IP nội bộ) hay khoá Gemini vào kho công khai; `qr-tai-app.png` trong thư mục là mã QR của bản GitHub Pages, được đưa lên kho để tiện tải về in/quét.
