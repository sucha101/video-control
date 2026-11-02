# Bọ cạp robot — 274 chi tiết, toàn bộ là code three.js

Không file 3D, không Blender. Mọi tấm giáp, khớp nối và thấu kính đều là hình học sinh trong
`src/scorpion.js`. Video **không phải quay màn hình**: mỗi khung hình là kết quả của một hàm thời gian duy nhất,
`frameState(t)` (`src/timeline.js`), 1.500 khung ở 60 fps = 25 giây.

## Chạy

```bash
npm install
npm start                 # xem trực tiếp: http://localhost:8080  (Space dừng/phát, ←/→ bước khung, H ẩn HUD)
npm run check             # kiểm chứng bằng số mọi khẳng định bên dưới (thêm --pixels để so điểm ảnh)
npm run render            # 1500 khung 1920×1080 → out/robot-scorpion.mp4  (cần ffmpeg + Chromium)
node render.mjs --frames 0,420,785 --w 1280 --h 720   # chỉ xuất ảnh tĩnh PNG vào out/stills/
```

Kết xuất dùng WebGL phần mềm (SwiftShader) nên chạy được cả trên máy không có GPU: ~1,5 giây/khung ở 1080p mỗi
tiến trình (`--workers N` để chạy song song; `--gpu` để dùng GPU thật nếu có).

## Mô hình

| Bộ phận | Chi tiết |
|---|---|
| 8 chân × 3 khớp | hông (xoay đứng) · đùi · gối, mỗi chân 16 chi tiết = 128 |
| Đuôi | 6 đốt × 5 chi tiết + 2 chi tiết gá đuôi + ngòi chích 5 chi tiết = 37 |
| Càng | 2 càng × 20 chi tiết (vai, khuỷu, cổ tay, bàn càng, ngón cố định + ngón động) = 40 |
| Mai | 10 tấm giáp trên 2 bản lề (mỗi bản lề: ống + 3 ngàm) = 18 |
| Lõi phản ứng | lõi, kính, 3 vòng, 4 thanh chống, rotor 6 cánh = 19 |
| Quang học | 2 mắt chính (4 lớp) + 6 mắt phụ + thanh cảm biến = 21 |
| Khung gầm | thân, bụng, sàn, nắp đầu/đuôi, ray, vách, ống xả = 11 |
| **Tổng** | **274** (`check.mjs` đếm trực tiếp từ cây đối tượng) |

## Một hàm thời gian

`frameState(t)` là hàm thuần tuý: không đọc đồng hồ, không nhớ khung trước, gọi theo thứ tự nào cũng ra cùng kết quả
(`check.mjs` kiểm tra điều này, kể cả so điểm ảnh từng bit). Hai bảng tích phân (quãng đường và góc rotor) được dựng
một lần từ chính các hàm thuần tuý đó.

* **Dáng đi**: `gaitState(D)` (`src/gait.js`) — một hàm cho cả tám chân (dáng tứ chi luân phiên như bọ cạp thật), pha =
  quãng đường/chu kỳ. Từ cùng một lần gọi ra vị trí bàn chân (đưa vào IK giải tích 3 khớp) **và** tải trọng từng chân
  (bảng thanh biểu đồ). Vì thế thanh tải hạ về 0 đúng khung bàn chân rời đất; tổng tải luôn bằng 196 N; bàn chân chống đất
  không trượt.
* **Console**: con trỏ tự nhấn QUANG HỌC → MAI → CÀNG → ĐUÔI → CHÂN L3 (3,7 · 5,35 · 7,0 · 8,65 · 10,3 s). Mỗi lần nhấn,
  camera chuyển cảnh và một bộ phận khác mở ra: thấu kính tách lớp dọc trục quang; 10 tấm mai mở lệch nhịp trên 2 bản lề
  lộ lõi + rotor; càng mở/khép; các đốt đuôi tách lớp; chân L3 tách lớp và hiện góc ba khớp. Số liệu trong thẻ thông tin
  là góc khớp thật của khung hình đó.
* **Giây 12**: đuôi vểnh lên, hai cú chích vào khung 753 (171 N) và khung 785 (**218 N**, đỉnh). Đầu ngòi giải bằng Newton
  để chạm đúng mặt bệ mục tiêu.
* **Giây 16 → 22**: bàn xoay quay 300°. 274 chi tiết bung xõa theo hướng tâm rồi tự ráp lại (lưới 274 ô trên HUD là trạng
  thái thật của từng chi tiết); chi tiết cuối vào chỗ lúc 21,48 s, trước khi vòng quay kết thúc.
* **Sau 22 s**: robot bước khỏi bàn xoay và rời khung hình (khung 1485 trở đi không còn chi tiết nào trong tầm nhìn).

## Cấu trúc

```
src/util.js      hàm toán thuần tuý, số ngẫu nhiên theo seed
src/spec.js      kích thước hình học dùng chung
src/gait.js      hàm dáng đi duy nhất (vị trí chân + tải trọng)
src/timeline.js  frameState(t): mọi thứ của một khung hình
src/scorpion.js  dựng 274 chi tiết + áp tư thế (chỉ gán góc)
src/world.js     sàn, đèn, bàn xoay, bệ mục tiêu, tia lửa
src/hud.js       HUD canvas 2D (console, tải trọng, lực chích, con trỏ…)
src/main.js      điểm vào: window.renderFrame(t) + xem trực tiếp
render.mjs       Playwright → ảnh từng khung → ffmpeg
check.mjs        kiểm chứng bằng số
```

Phông JetBrains Mono (OFL) được kèm trong `fonts/`.
