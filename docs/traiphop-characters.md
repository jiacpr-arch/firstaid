# ตัวละครจักรวาลไตรภพ ใน firstaid

ตัวละครทุกตัวในเกมและเคสของ repo นี้ อ้างอิงทะเบียนกลางที่ repo **jiacpr-arch/traiphop-universe** (`registry.csv`, `mapping/source_to_id.csv`)
ถ้าข้อมูลขัดกัน ให้ยึดทะเบียนกลาง ห้ามสร้างตัวละครหรือบุคลากรใหม่เองในเคส

## กฎ
- เว็บและเกมนี้ใช้รูปการ์ตูนเดิมต่อ ไม่ต้องสร้างใหม่ — เปลี่ยนแค่ชื่อและข้อมูลตัวละคร (ตัวละครแบบคนจริงใช้ทำคลิปเท่านั้น — พี่เจี่ยกำหนด 29 พ.ย. 2026)
- ห้ามแก้ข้อมูลทางคลินิกของเคส
- ผู้ป่วยทุกคนมีชื่อจริง 2 พยางค์ + ชื่อเล่น ในบทพูดเรียกชื่อเล่น หัวเคสใช้ “คุณ{ชื่อจริง} ({ชื่อเล่น}) · …” เด็กใช้ “น้อง{ชื่อเล่น} ({ชื่อจริง}) · …”
- ตัวประจำ (ครูฟ้า พิม ลุงชัย) และทีมหลัก (หมอพร้อม) ใช้ชื่อเดิม · รูปกลาง `victim_auntie`, `mom` ฯลฯ เป็นแม่แบบ ไม่ผูกกับตัวละครคนใด
- เคสที่มีหมอ พยาบาล หรือเจ้าหน้าที่ ใช้ทีมหลักเท่านั้น · โรงพยาบาลในเรื่องชื่อ **โรงพยาบาลชีวา**

## ตัวละครในแต่ละเคส

ใส่แล้วในไฟล์: ฟิลด์ `patients` + ชื่อนำหน้า `subtitle` (เกม `src/courses/firstaid/game/*`) / `summary` (`src/courses/firstaid/scenarios.js`)

| ไฟล์ | เคส | ชื่อเดิม | บทบาท | รหัส | ชื่อใหม่ |
|---|---|---|---|---|---|
| `src/courses/firstaid/game/faAnaphylaxis.js` | fa-anaphylaxis-01 | มายด์ | ผู้ป่วย | C006 | น้องมายด์ (มายด์) |
| `src/courses/firstaid/game/faAnaphylaxis.js` | fa-anaphylaxis-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faAnaphylaxis.js` | fa-anaphylaxis-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faAnaphylaxis.js` | fa-anaphylaxis-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faBleeding.js` | fa-bleeding-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faBleeding.js` | fa-bleeding-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faBleeding.js` | fa-bleeding-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faBleeding.js` | fa-bleeding-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faBleeding.js` | fa-bleeding-01 | ป้าแม่ค้า | ผู้ป่วย | C133 | เกสร วงศ์ษา (ก้อย) |
| `src/courses/firstaid/game/faBurn.js` | fa-burn-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faBurn.js` | fa-burn-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faBurn.js` | fa-burn-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faBurn.js` | fa-burn-01 | (ไม่ระบุชื่อ) พนักงานร้านก๋วยเตี๋ยว | ผู้ป่วย | C028 | ธนู พงษ์ไพบูลย์ (คุกกี้) |
| `src/courses/firstaid/game/faChemical.js` | fa-chemical-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faChemical.js` | fa-chemical-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faChemical.js` | fa-chemical-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faChemical.js` | fa-chemical-01 | (ไม่ระบุชื่อ) พี่แม่บ้าน | ผู้ป่วย | C109 | พิมพ์ใจ ศรีทองคำ (นุ่น) |
| `src/courses/firstaid/game/faChemical.js` | fa-chemical-01 | (ไม่ระบุชื่อ) เพื่อนบ้านที่แนะนำน้ำมะนาว | ผู้เห็นเหตุการณ์ | C187 | ปกรณ์ ปัญญาดี (ปลื้ม) |
| `src/courses/firstaid/game/faChestPain.js` | fa-chestpain-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faChestPain.js` | fa-chestpain-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faChestPain.js` | fa-chestpain-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faChestPain.js` | fa-chestpain-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faChestPain.js` | fa-chestpain-01 | (ไม่ระบุชื่อ) ลุงที่ร้านบุฟเฟ่ต์ | ผู้ป่วย | C088 | เศรษฐา ตั้งศิริวัฒน์ (เฮง) |
| `src/courses/firstaid/game/faChoking.js` | fa-choking-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faChoking.js` | fa-choking-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faChoking.js` | fa-choking-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faChoking.js` | fa-choking-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faChoking.js` | fa-choking-01 | (ไม่ระบุชื่อ) ป้าโต๊ะข้างๆ | ผู้ป่วย | C123 | อนงค์ สายบัว (อ้อม) |
| `src/courses/firstaid/game/faCprAed.js` | fa-cpr-aed-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faCprAed.js` | fa-cpr-aed-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faCprAed.js` | fa-cpr-aed-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faCprAed.js` | fa-cpr-aed-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faCprAed.js` | fa-cpr-aed-01 | (ไม่ระบุชื่อ) ลุงที่ล้มกลางตลาด | ผู้ป่วย | C085 | ธงชัย พงษ์ไพบูลย์ (โกโก้) |
| `src/courses/firstaid/game/faCprAed.js` | fa-cpr-aed-01 | (ไม่ระบุชื่อ) พี่เสื้อแดง | ผู้เห็นเหตุการณ์ | C186 | นิรุตต์ นาคสวัสดิ์ (หมึก) |
| `src/courses/firstaid/game/faCprAed.js` | fa-cpr-aed-01 | (ไม่ระบุชื่อ) น้องที่วิ่งไปหา AED | ผู้เห็นเหตุการณ์ | C186 | นิรุตต์ นาคสวัสดิ์ (หมึก) |
| `src/courses/firstaid/game/faDrowning.js` | fa-drowning-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faDrowning.js` | fa-drowning-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faDrowning.js` | fa-drowning-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faDrowning.js` | fa-drowning-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faDrowning.js` | fa-drowning-01 | น้องโดม | ผู้ป่วย | C067 | ทองดี ทองสุข (เม็ดขนุน) |
| `src/courses/firstaid/game/faDrowning.js` | fa-drowning-01 | (ไม่ระบุชื่อ) เพื่อนของน้องโดม | ผู้เห็นเหตุการณ์ | C186 | นิรุตต์ นาคสวัสดิ์ (หมึก) |
| `src/courses/firstaid/game/faFainting.js` | fa-fainting-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faFainting.js` | fa-fainting-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faFainting.js` | fa-fainting-01 | น้องฝ้าย | ผู้ป่วย | C110 | ธมนต์ พงษ์ไพบูลย์ (วานิลลา) |
| `src/courses/firstaid/game/faFracture.js` | fa-fracture-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faFracture.js` | fa-fracture-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faFracture.js` | fa-fracture-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faFracture.js` | fa-fracture-01 | (ไม่ระบุชื่อ) ป้าแม่บ้านที่ตกบันได | ผู้ป่วย | C123 | อนงค์ สายบัว (อ้อม) |
| `src/courses/firstaid/game/faHeatStroke.js` | fa-heatstroke-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faHeatStroke.js` | fa-heatstroke-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faHeatStroke.js` | fa-heatstroke-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faHeatStroke.js` | fa-heatstroke-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faHeatStroke.js` | fa-heatstroke-01 | (ไม่ระบุชื่อ) พี่นักวิ่ง | ผู้ป่วย | C030 | วิสา ศิลาวงศ์ (เพชร) |
| `src/courses/firstaid/game/faHeatStroke.js` | fa-heatstroke-01 | (ไม่ระบุชื่อ) เพื่อนนักวิ่ง | ผู้เห็นเหตุการณ์ | C186 | นิรุตต์ นาคสวัสดิ์ (หมึก) |
| `src/courses/firstaid/game/faHypoglycemia.js` | fa-hypoglycemia-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faHypoglycemia.js` | fa-hypoglycemia-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faHypoglycemia.js` | fa-hypoglycemia-01 | (ไม่ระบุชื่อ) ลุงหน้าปากซอย | ผู้ป่วย | C091 | วิเชียร ศิลาวงศ์ (ทับทิม) |
| `src/courses/firstaid/game/faHypoglycemia.js` | fa-hypoglycemia-01 | (ไม่ระบุชื่อ) เด็กแว้น | ผู้เห็นเหตุการณ์ | C186 | นิรุตต์ นาคสวัสดิ์ (หมึก) |
| `src/courses/firstaid/game/faInfantChoking.js` | fa-infantchoking-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faInfantChoking.js` | fa-infantchoking-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faInfantChoking.js` | fa-infantchoking-01 | น้องมิลค์ | ผู้ป่วย | C019 | ทองเงิน ทองสุข (ทองหยอด) |
| `src/courses/firstaid/game/faInfantChoking.js` | fa-infantchoking-01 | (ไม่ระบุชื่อ) แม่ของน้องมิลค์ | ญาติ | C184 | ทองพิน ทองสุข (ข้าวต้มมัด) |
| `src/courses/firstaid/game/faSeizure.js` | fa-seizure-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faSeizure.js` | fa-seizure-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faSeizure.js` | fa-seizure-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faSeizure.js` | fa-seizure-01 | น้องแนน | ผู้ป่วย | C114 | รุจี ริมนที (ฟอง) |
| `src/courses/firstaid/game/faSnakeBite.js` | fa-snakebite-01 | ลุงชัย | ผู้ป่วย | C013 | ลุงชัย |
| `src/courses/firstaid/game/faSnakeBite.js` | fa-snakebite-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faSnakeBite.js` | fa-snakebite-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faSnakeBite.js` | fa-snakebite-01 | (ไม่ระบุชื่อ) เพื่อนบ้านที่จะตีงู | ผู้เห็นเหตุการณ์ | C186 | นิรุตต์ นาคสวัสดิ์ (หมึก) |
| `src/courses/firstaid/game/faSpine.js` | fa-spine-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faSpine.js` | fa-spine-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faSpine.js` | fa-spine-01 | ลุงชัย | ผู้ช่วยเหลือ | C013 | ลุงชัย |
| `src/courses/firstaid/game/faSpine.js` | fa-spine-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faSpine.js` | fa-spine-01 | (ไม่ระบุชื่อ) หนุ่มไรเดอร์ส่งอาหาร | ผู้ป่วย | C103 | จารึก กลิ่นจันทร์ (ดาวเหนือ) |
| `src/courses/firstaid/game/faStroke.js` | fa-stroke-01 | พิม | ผู้เห็นเหตุการณ์ | C012 | พิม |
| `src/courses/firstaid/game/faStroke.js` | fa-stroke-01 | ครูฟ้า | อื่นๆ | C011 | ครูฟ้า |
| `src/courses/firstaid/game/faStroke.js` | fa-stroke-01 | จนท. 1669 | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/game/faStroke.js` | fa-stroke-01 | (ไม่ระบุชื่อ) คุณป้าที่วงข้าวเย็น | ผู้ป่วย | C126 | กรองแก้ว วงศ์ษา (กิ๊ฟ) |
| `src/courses/firstaid/game/faStroke.js` | fa-stroke-01 | (ไม่ระบุชื่อ) ญาติของคุณป้า | ญาติ | C176 | กานดา วงศ์ษา (กิ่ง) |
| `src/courses/firstaid/scenarios.js` | adult-choking | (ไม่ระบุชื่อ) เพื่อนที่สำลักอาหาร | ผู้ป่วย | C037 | ประสาน ปัญญาดี (ปุ้ย) |
| `src/courses/firstaid/scenarios.js` | amputation | (ไม่ระบุชื่อ) คนงานนิ้วขาดจากเครื่องจักร | ผู้ป่วย | C047 | ระพี ริมนที (น้ำค้าง) |
| `src/courses/firstaid/scenarios.js` | anaphylaxis-epipen | (ไม่ระบุชื่อ) เพื่อนที่แพ้อาหารทะเล | ผู้ป่วย | C022 | อนุช สายบัว (ออม) |
| `src/courses/firstaid/scenarios.js` | assess-recovery | (ไม่ระบุชื่อ) คนนอนหมดสติที่ยังหายใจ | ผู้ป่วย | C035 | สุดใจ สุขสวัสดิ์ (ทานตะวัน) |
| `src/courses/firstaid/scenarios.js` | asthma-attack | (ไม่ระบุชื่อ) เพื่อนที่หอบหืดกำเริบ | ผู้ป่วย | C036 | นิยม นาคสวัสดิ์ (นก) |
| `src/courses/firstaid/scenarios.js` | beach-drowning | (ไม่ระบุชื่อ) เด็ก 10 ขวบลอยคว่ำที่ชายหาด | ผู้ป่วย | C067 | ทองดี ทองสุข (เม็ดขนุน) |
| `src/courses/firstaid/scenarios.js` | bee-sting | (ไม่ระบุชื่อ) ผู้ถูกผึ้งต่อย | ผู้ป่วย | C056 | มั่นคง ทองมา (ติ๊ก) |
| `src/courses/firstaid/scenarios.js` | bleeding-direct | (ไม่ระบุชื่อ) เพื่อนที่ถูกมีดบาดแขน | ผู้ป่วย | C044 | ธำรง พงษ์ไพบูลย์ (โดนัท) |
| `src/courses/firstaid/scenarios.js` | bleeding-tourniquet | (ไม่ระบุชื่อ) ผู้บาดเจ็บเลือดพุ่งจากต้นแขน | ผู้ป่วย | C045 | ศรีดี ตั้งศิริวัฒน์ (ตี๋) |
| `src/courses/firstaid/scenarios.js` | call-1669-alone | (ไม่ระบุชื่อ) เจ้าหน้าที่ 1669 (สถานการณ์จำลอง) | เจ้าหน้าที่ | C008 | หมอพร้อม |
| `src/courses/firstaid/scenarios.js` | call-1669-alone | (ไม่ระบุชื่อ) เพื่อนที่ล้มหมดสติในออฟฟิศ | ผู้ป่วย | C034 | บุญนำ บุญมาก (มังคุด) |
| `src/courses/firstaid/scenarios.js` | car-accident | (ไม่ระบุชื่อ) ผู้ขับขี่จักรยานยนต์ที่นอนข้างถนน | ผู้ป่วย | C050 | สุรินทร์ สุขสวัสดิ์ (กล้วยไม้) |
| `src/courses/firstaid/scenarios.js` | chemical-skin | (ไม่ระบุชื่อ) คนงานที่สารเคมีโดนผิวหนัง | ผู้ป่วย | C060 | ศรีวัน ตั้งศิริวัฒน์ (หมวย) |
| `src/courses/firstaid/scenarios.js` | chemical-splash | (ไม่ระบุชื่อ) พนักงานล้างถังเคมีที่โดนสารเข้าตา | ผู้ป่วย | C105 | มานะ ทองมา (ตุ้ย) |
| `src/courses/firstaid/scenarios.js` | chemical-swallow | (ไม่ระบุชื่อ) คนงานที่กลืนสารกัดกร่อน | ผู้ป่วย | C059 | ธาดา พงษ์ไพบูลย์ (พุดดิ้ง) |
| `src/courses/firstaid/scenarios.js` | chest-pain-elderly | (ไม่ระบุชื่อ) คุณยายเบาหวานที่แสบร้อนอก | ผู้ป่วย | C135 | ธารา พงษ์ไพบูลย์ (มอคค่า) |
| `src/courses/firstaid/scenarios.js` | child-choking | (ไม่ระบุชื่อ) ลูก 4 ขวบของเพื่อน | ผู้ป่วย | C024 | ชีวัน ชื่นใจ (บีม) |
| `src/courses/firstaid/scenarios.js` | duty-consent | (ไม่ระบุชื่อ) คนนั่งซึมสับสนอีกมุมห้อง | ผู้ป่วย | C032 | รังสี ริมนที (ธาร) |
| `src/courses/firstaid/scenarios.js` | duty-consent | (ไม่ระบุชื่อ) เพื่อนร่วมงานที่หกล้มเข่าถลอก | ผู้ป่วย | C104 | ชัยยศ ชื่นใจ (เบนซ์) |
| `src/courses/firstaid/scenarios.js` | fainting-event | (ไม่ระบุชื่อ) คนยืนนานกลางแดดในงานพิธี | ผู้ป่วย | C038 | อาทร สายบัว (อิง) |
| `src/courses/firstaid/scenarios.js` | fire-electric | (ไม่ระบุชื่อ) เพื่อนที่เสื้อติดไฟ | ผู้ป่วย | C053 | อุทัย สายบัว (เอิง) |
| `src/courses/firstaid/scenarios.js` | fire-electric | (ไม่ระบุชื่อ) เพื่อนที่ถูกไฟฟ้าช็อต | ผู้ป่วย | C054 | จรัล กลิ่นจันทร์ (เมฆ) |
| `src/courses/firstaid/scenarios.js` | fracture-ankle | (ไม่ระบุชื่อ) เพื่อนข้อเท้าผิดรูป | ผู้ป่วย | C052 | ประพันธ์ ปัญญาดี (ปั้น) |
| `src/courses/firstaid/scenarios.js` | heat-stroke | (ไม่ระบุชื่อ) คนงานที่ล้มกลางแดด | ผู้ป่วย | C057 | กำธร วงศ์ษา (กวาง) |
| `src/courses/firstaid/scenarios.js` | hypo-conscious | (ไม่ระบุชื่อ) เพื่อนเบาหวานที่น้ำตาลตก (ยังรู้สึกตัว) | ผู้ป่วย | C039 | จันทร์ดี กลิ่นจันทร์ (แสง) |
| `src/courses/firstaid/scenarios.js` | hypo-unconscious | (ไม่ระบุชื่อ) เพื่อนเบาหวานที่ซึมกลืนไม่ได้ | ผู้ป่วย | C040 | ชลธี ชื่นใจ (เบียร์) |
| `src/courses/firstaid/scenarios.js` | hypothermia | (ไม่ระบุชื่อ) คนงานห้องเย็น | ผู้ป่วย | C058 | เพิ่มพูน ศรีทองคำ (นิว) |
| `src/courses/firstaid/scenarios.js` | impaled-object | (ไม่ระบุชื่อ) คนงานถูกเหล็กเส้นทิ่มคาขา | ผู้ป่วย | C048 | ทองสา ทองสุข (ทองหยิบ) |
| `src/courses/firstaid/scenarios.js` | internal-bleeding | (ไม่ระบุชื่อ) ผู้บาดเจ็บตกเลือดภายใน | ผู้ป่วย | C049 | บุญทัน บุญมาก (ลำไย) |
| `src/courses/firstaid/scenarios.js` | kitchen-burn | (ไม่ระบุชื่อ) แม่ของผู้เล่นที่โดนน้ำมันลวก | ผู้ป่วย | PLAYER | — |
| `src/courses/firstaid/scenarios.js` | mall-collapse | (ไม่ระบุชื่อ) ชายวัย 50 ที่ล้มในห้าง | ผู้ป่วย | C083 | วีระ ศิลาวงศ์ (นิล) |
| `src/courses/firstaid/scenarios.js` | nosebleed | (ไม่ระบุชื่อ) เพื่อนที่เลือดกำเดาไหล | ผู้ป่วย | C046 | วนัส ศิลาวงศ์ (มรกต) |
| `src/courses/firstaid/scenarios.js` | pregnant-choking | (ไม่ระบุชื่อ) หญิงตั้งครรภ์ที่สำลักอาหาร | ผู้ป่วย | C134 | พิมพา ศรีทองคำ (น้ำหวาน) |
| `src/courses/firstaid/scenarios.js` | safety-scene-ppe | (ไม่ระบุชื่อ) เพื่อนที่ล้มในห้องเก็บสารเคมี | ผู้ป่วย | C033 | ทองมี ทองสุข (ฝอยทอง) |
| `src/courses/firstaid/scenarios.js` | seizure-care | (ไม่ระบุชื่อ) เพื่อนที่ชักเกร็งกลางที่ทำงาน | ผู้ป่วย | C042 | เกษม วงศ์ษา (กัน) |
| `src/courses/firstaid/scenarios.js` | seizure-care | (ไม่ระบุชื่อ) เพื่อนข้างๆ ที่จะเอาช้อนใส่ปาก | ผู้เห็นเหตุการณ์ | C187 | ปกรณ์ ปัญญาดี (ปลื้ม) |
| `src/courses/firstaid/scenarios.js` | shock-bleeding | (ไม่ระบุชื่อ) คนงานที่เสียเลือดมากจนช็อก | ผู้ป่วย | C043 | พูนสุข ศรีทองคำ (หน่อย) |
| `src/courses/firstaid/scenarios.js` | snake-bite | (ไม่ระบุชื่อ) คนงานถูกงูกัดในสวน | ผู้ป่วย | C055 | ชยุต ชื่นใจ (บิว) |
| `src/courses/firstaid/scenarios.js` | spine-fall | (ไม่ระบุชื่อ) คนตกบันไดเจ็บคอ | ผู้ป่วย | C051 | นที นาคสวัสดิ์ (ปลา) |
| `src/courses/firstaid/scenarios.js` | stroke-fast | (ไม่ระบุชื่อ) เพื่อนที่ปากเบี้ยวแขนขวาอ่อนแรง | ผู้ป่วย | C041 | มนัส ทองมา (ต้า) |
| `src/courses/firstaid/scenarios.js` | workplace-heart-attack | (ไม่ระบุชื่อ) พนักงานชาย 55 ปีที่แน่นหน้าอก | ผู้ป่วย | C085 | ธงชัย พงษ์ไพบูลย์ (โกโก้) |
