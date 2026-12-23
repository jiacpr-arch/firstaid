// ชุดหลักสูตร "พร้อมช่วย" 24 ชุด แยกตามอาชีพ/สถานที่ — ใช้กับปุ่ม "เลือกชุดหลักสูตร" ใน StationManager
// มีแค่ชื่อฐาน ไม่มีเนื้อหาการรักษา; ใบประเมินของฐานใหม่รอผู้สอนอาวุโสอนุมัติก่อนค่อยเพิ่ม
// ชื่อฐานที่มีใบประเมินแล้วต้องตรงกับ DEFAULT_STATIONS (หลังตัด "ฐาน N: ") เพื่อให้ระบบแนะนำใบถูก
export const STATION_NAMES = {
  K2: 'CPR ผู้ใหญ่ + AED',
  K3: 'สำลัก (Heimlich)',
  K4: 'จัดท่าตะแคง',
  S1: 'ห้ามเลือดและพันแผล',
  S2: 'เลือดออกรุนแรง (สายรัดห้ามเลือด)',
  S3: 'แผลไหม้',
  S4: 'กระดูกหัก/เข้าเฝือก',
  S5: 'บาดเจ็บศีรษะ คอ หลัง',
  S6: 'เจ็บหน้าอก/อัมพาต',
  S7: 'เป็นลม/ชัก',
  S8: 'แพ้รุนแรง',
  S9: 'หอบหืด',
  S10: 'น้ำตาลตก',
  S11: 'ลมแดด',
  S12: 'จมน้ำ',
  S13: 'CPR และสำลักในเด็ก',
  S14: 'CPR และสำลักในทารก',
  S15: 'สารเคมี',
  S16: 'งู สัตว์ และแมลง',
  S17: 'แผลเล็ก เลือดกำเดา ฟัน ตา',
  S18: 'ไฟฟ้าช็อต',
  S19: 'เคลื่อนย้ายผู้ป่วย',
  S20: 'ผู้บาดเจ็บหลายคน',
  S21: 'ตัวเย็น',
}

export const CORE_STATIONS = ['K2', 'K3', 'K4']

export const COURSE_GROUPS = [
  { id: 'work', label: 'สถานที่ทำงาน' },
  { id: 'service', label: 'ท่องเที่ยว บริการ และกีฬา' },
  { id: 'child', label: 'เด็ก ครอบครัว และสถานศึกษา' },
  { id: 'community', label: 'สุขภาพและชุมชน' },
  { id: 'public', label: 'หน่วยงานรัฐและอาสา' },
]

// main = ฐานหลัก (ติ๊กไว้ให้), elective = ฐานเลือก (ครูติ๊กเพิ่มเอง)
export const COURSE_SETS = [
  { id: 'building', group: 'work', name: 'อาคาร / ออฟฟิศ / คอนโด', main: ['S6', 'S7', 'S1'], elective: ['S10', 'S4'] },
  { id: 'factory', group: 'work', name: 'โรงงาน', main: ['S2', 'S3', 'S15'], elective: ['S18', 'S5'] },
  { id: 'construction', group: 'work', name: 'ไซต์งานก่อสร้าง', main: ['S2', 'S5', 'S11'], elective: ['S18', 'S4'] },
  { id: 'electrical', group: 'work', name: 'งานไฟฟ้า', main: ['S18', 'S3', 'S5'], elective: ['S2', 'S11'], note: 'ใช้แทนการอบรมความปลอดภัยด้านไฟฟ้าตามกฎหมายไม่ได้' },
  { id: 'transport', group: 'work', name: 'ขนส่ง / คนขับ', main: ['S2', 'S5', 'S6'], elective: ['S4', 'S7'] },
  { id: 'security', group: 'work', name: 'รปภ.', main: ['S7', 'S1', 'S20'], elective: ['S6', 'S5'] },
  { id: 'event', group: 'work', name: 'งานอีเวนต์ / ห้าง', main: ['S7', 'S11', 'S20'], elective: ['S8', 'S6'] },
  { id: 'hotel', group: 'service', name: 'โรงแรม / รีสอร์ต', main: ['S12', 'S8', 'S6'], elective: ['S3', 'S1', 'S11'] },
  { id: 'kitchen', group: 'service', name: 'ครัว / ร้านอาหาร', main: ['S8', 'S3', 'S1'], elective: ['S7', 'S13'] },
  { id: 'spa', group: 'service', name: 'สปา / ร้านนวด', main: ['S7', 'S8', 'S6'], elective: ['S3', 'S10'] },
  { id: 'fitness', group: 'service', name: 'ฟิตเนส / สนามกีฬา', main: ['S6', 'S4', 'S11'], elective: ['S5', 'S9'] },
  { id: 'watertour', group: 'service', name: 'ทัวร์ทางน้ำ', main: ['S12', 'S11', 'S8'], elective: ['S5', 'S1'] },
  { id: 'pool', group: 'service', name: 'สระว่ายน้ำ', main: ['S12', 'S13'], elective: ['S5', 'S11', 'S7'], note: 'ไม่ใช่ใบรับรองไลฟ์การ์ด · แบบเต็มวันให้เพิ่มฐานบาดเจ็บศีรษะ คอ หลัง' },
  { id: 'trekking', group: 'service', name: 'เดินป่า / แคมป์', main: ['S16', 'S4', 'S11'], elective: ['S21', 'S19', 'S8'] },
  { id: 'school', group: 'child', name: 'โรงเรียน (ครู / บุคลากร)', main: ['S13', 'S7', 'S4'], elective: ['S8', 'S9', 'S17', 'S11'] },
  { id: 'student', group: 'child', name: 'นักเรียน / นักศึกษา', main: ['S1', 'S7', 'S4'], elective: ['S17', 'S11'] },
  { id: 'nursery', group: 'child', name: 'เนอสเซอรี่ / ศูนย์เด็กเล็ก', main: ['S14', 'S13'], elective: ['S7', 'S8', 'S17', 'S3'], note: 'แบบเต็มวันให้เพิ่มฐานเป็นลม/ชัก' },
  { id: 'family', group: 'child', name: 'ครอบครัว / พี่เลี้ยง', main: ['S14', 'S3', 'S7'], elective: ['S17', 'S8'] },
  { id: 'caregiver', group: 'community', name: 'ผู้ดูแลผู้สูงอายุ', main: ['S6', 'S4', 'S10'], elective: ['S1', 'S7', 'S19'] },
  { id: 'clinic', group: 'community', name: 'พนักงานคลินิก / ร้านยา', main: ['S8', 'S7', 'S6'], elective: ['S10', 'S9'], note: 'สำหรับพนักงานที่ไม่ใช่บุคลากรแพทย์ — บุคลากรแพทย์ใช้ BLS/ALS' },
  { id: 'community', group: 'community', name: 'ชุมชน / อสม.', main: ['S6', 'S10', 'S16'], elective: ['S1', 'S11'] },
  { id: 'farm', group: 'community', name: 'เกษตรกร / ฟาร์ม', main: ['S16', 'S15', 'S11'], elective: ['S2', 'S18'] },
  { id: 'military', group: 'public', name: 'ทหาร', main: ['S2', 'S4', 'S5', 'S11'], elective: ['S16', 'S3', 'S12'], note: 'ใช้แบบเต็มวัน · เป็นปฐมพยาบาลพลเรือน ไม่ใช่การดูแลผู้บาดเจ็บในสนามรบ' },
  { id: 'volunteer', group: 'public', name: 'ตำรวจ / อปพร. / กู้ภัย', main: ['S2', 'S5', 'S20'], elective: ['S19', 'S12'], note: 'ไม่ใช่ใบรับรองผู้ปฏิบัติการฉุกเฉินการแพทย์' },
]

export const EXAM_STATION = { name: 'สอบปฏิบัติ', kind: 'exam' }

export const courseSetById = (id) => COURSE_SETS.find((c) => c.id === id) || null

// ลำดับฐานของชุด: แกน → หลัก → เลือก
export const courseStationCodes = (course) => [...CORE_STATIONS, ...course.main, ...course.elective]

// ฐานที่ติ๊กไว้ให้ตั้งแต่ต้น
export const defaultStationCodes = (course) => [...CORE_STATIONS, ...course.main]

// แปลงฐานที่ครูเลือกเป็น payload ของ POST /api/attendance/stations — เลขฐานเรียงต่อกันตามที่เลือกจริง
export function buildCourseStations(course, selectedCodes, { withExam = false } = {}) {
  const picked = new Set(selectedCodes)
  const rows = courseStationCodes(course)
    .filter((code) => picked.has(code))
    .map((code, i) => ({ name: `ฐาน ${i + 1}: ${STATION_NAMES[code]}`, kind: 'practice' }))
  return withExam && rows.length ? [...rows, { ...EXAM_STATION }] : rows
}
