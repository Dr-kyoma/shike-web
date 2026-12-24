import { useRef, useState } from "react";
import type { CourseSelectionInput } from "@/api/types";
import { Button, Dialog } from "@/components/common";

export interface TimetableManualModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitCourse: (course: CourseSelectionInput) => void;
}

export function TimetableManualModal({
  open,
  onClose,
  onSubmitCourse,
}: TimetableManualModalProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [credits, setCredits] = useState("2");
  const [category, setCategory] = useState("");
  const [examType, setExamType] = useState("");
  const [teacher, setTeacher] = useState("");
  const [adminClass, setAdminClass] = useState("");
  const [timeRaw, setTimeRaw] = useState("");
  const [location, setLocation] = useState("");
  const [isOnline, setIsOnline] = useState<"0" | "1">("0");
  const [nameError, setNameError] = useState("");

  const nameInputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setName("");
    setCode("");
    setCredits("2");
    setCategory("");
    setExamType("");
    setTeacher("");
    setAdminClass("");
    setTimeRaw("");
    setLocation("");
    setIsOnline("0");
    setNameError("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("请填写课程名称");
      nameInputRef.current?.focus();
      return;
    }

    const parsedCredits = Number.parseFloat(credits);
    const manualId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    onSubmitCourse({
      manual_course: 1,
      manual_id: manualId,
      course_code: code.trim(),
      course_name: trimmedName,
      credits: Number.isFinite(parsedCredits) ? parsedCredits : 2,
      category_norm: category.trim(),
      category_raw: category.trim(),
      exam_type: examType.trim(),
      teacher: teacher.trim(),
      admin_class: adminClass.trim(),
      time_raw: timeRaw.trim(),
      location: location.trim(),
      is_online: isOnline === "1" ? 1 : 0,
      has_time_info: timeRaw.trim() ? 1 : 0,
      actual_selected: 1,
      source: "manual_course",
    });
    resetForm();
    onClose();
  };

  const fieldCls =
    "w-full h-9 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="手动录入自定课程"
      subtitle="录入后会自动加入当前方案备选并排入周课表，支持标准排课时间格式解析"
      size="md"
    >
      <form id="manual-course-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="manual-name" className="block text-xs font-medium text-ink">
              课程名称 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              ref={nameInputRef}
              id="manual-name"
              name="course_name"
              type="text"
              required
              value={name}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "manual-name-error" : undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError("");
              }}
              placeholder="例如：高等数学、创新创业实践"
              className={fieldCls}
            />
            {nameError && (
              <p id="manual-name-error" role="alert" className="text-xs text-danger-text">
                {nameError}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-code" className="block text-xs font-medium text-ink-secondary">
              课程代码
            </label>
            <input
              id="manual-code"
              name="course_code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="可留空"
              autoCorrect="off"
              spellCheck={false}
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-credits" className="block text-xs font-medium text-ink-secondary">
              学分
            </label>
            <input
              id="manual-credits"
              name="credits"
              type="number"
              min="0"
              max="20"
              step="0.5"
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              className={fieldCls}
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="manual-time" className="block text-xs font-medium text-ink-secondary">
              上课时间
            </label>
            <input
              id="manual-time"
              name="time_raw"
              type="text"
              value={timeRaw}
              onChange={(e) => setTimeRaw(e.target.value)}
              placeholder="例如：1-16 二[1-2节] 或 1-16单 四[6-7节]"
              autoCorrect="off"
              spellCheck={false}
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-teacher" className="block text-xs font-medium text-ink-secondary">
              任课教师
            </label>
            <input
              id="manual-teacher"
              name="teacher"
              type="text"
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
              placeholder="教师姓名"
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-location" className="block text-xs font-medium text-ink-secondary">
              上课教室 / 校区
            </label>
            <input
              id="manual-location"
              name="location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="例如：麦庐 翼轸楼东201"
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-category" className="block text-xs font-medium text-ink-secondary">
              毕业要求板块
            </label>
            <input
              id="manual-category"
              name="category_norm"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="例如：通识选修课、专业选修课"
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-online" className="block text-xs font-medium text-ink-secondary">
              授课方式
            </label>
            <select
              id="manual-online"
              name="is_online"
              value={isOnline}
              onChange={(e) => setIsOnline(e.target.value === "1" ? "1" : "0")}
              className={fieldCls}
            >
              <option value="0">线下课程（排入周网格）</option>
              <option value="1">在线网课（归入网课列表）</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-exam" className="block text-xs font-medium text-ink-secondary">
              考核方式
            </label>
            <input
              id="manual-exam"
              name="exam_type"
              type="text"
              value={examType}
              onChange={(e) => setExamType(e.target.value)}
              placeholder="考试 / 考查"
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="manual-class" className="block text-xs font-medium text-ink-secondary">
              行政班级
            </label>
            <input
              id="manual-class"
              name="admin_class"
              type="text"
              value={adminClass}
              onChange={(e) => setAdminClass(e.target.value)}
              placeholder="可留空"
              className={fieldCls}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
          <Button variant="ghost" size="sm" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" variant="primary" size="sm">
            保存并排入课表
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
