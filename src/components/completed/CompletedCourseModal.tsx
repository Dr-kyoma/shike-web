import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type {
  CompletedCourseRecord,
  CreateCompletedCourseRequest,
  UpdateCompletedCourseRequest,
} from "@/api/types";
import { Button, Dialog } from "@/components/common";
import { cn } from "@/utils/cn";

const CUSTOM_CAT = "__custom__";
const FAIL_SCORES = new Set(["不及格", "不通过", "挂科", "缺考", "F", "f"]);

function inferScoreFailed(score: string): boolean | null {
  const clean = score.trim();
  if (!clean) return null;
  if (FAIL_SCORES.has(clean)) return true;
  const num = Number(clean);
  return Number.isFinite(num) ? num < 60 : null;
}

export interface CompletedCourseModalProps {
  open: boolean;
  editingRow: CompletedCourseRecord | null;
  defaultTerm: string;
  termOptions: string[];
  categoryOptions: string[];
  submitting: boolean;
  onClose: () => void;
  onCreate: (payload: CreateCompletedCourseRequest) => Promise<void>;
  onUpdate: (recordId: number, payload: UpdateCompletedCourseRequest) => Promise<void>;
}

export function CompletedCourseModal({
  open,
  editingRow,
  defaultTerm,
  termOptions,
  categoryOptions,
  submitting,
  onClose,
  onCreate,
  onUpdate,
}: CompletedCourseModalProps) {
  const isEdit = Boolean(editingRow);
  const termListId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const uniqueCategories = useMemo(
    () => Array.from(new Set(categoryOptions.map((c) => c.trim()).filter((c) => c && c !== "未归类"))),
    [categoryOptions],
  );

  const [term, setTerm] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [credits, setCredits] = useState("2");
  const [score, setScore] = useState("");
  const [categorySelect, setCategorySelect] = useState("");
  const [customCategory, setCustomCategory] = useState("");
  const [isFailed, setIsFailed] = useState(false);
  const [failTouched, setFailTouched] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!open) return;
    setFormError("");
    setFailTouched(false);
    if (editingRow) {
      setTerm(editingRow.term || defaultTerm || "");
      setCourseCode(editingRow.course_code || "");
      setCourseName(editingRow.course_name || "");
      setCredits(String(editingRow.credits ?? 2));
      setScore(editingRow.score || "");
      setIsFailed(Boolean(editingRow.is_failed));
      const rawCat = (editingRow.category_raw || editingRow.category_norm || "").trim();
      if (!rawCat) {
        setCategorySelect("");
        setCustomCategory("");
      } else if (uniqueCategories.includes(rawCat)) {
        setCategorySelect(rawCat);
        setCustomCategory("");
      } else {
        setCategorySelect(CUSTOM_CAT);
        setCustomCategory(rawCat);
      }
    } else {
      setTerm(defaultTerm || termOptions[0] || "");
      setCourseCode("");
      setCourseName("");
      setCredits("2");
      setScore("");
      setCategorySelect("");
      setCustomCategory("");
      setIsFailed(false);
    }
  }, [open, editingRow, defaultTerm, termOptions, uniqueCategories]);

  const handleScoreChange = (nextScore: string) => {
    setScore(nextScore);
    if (!failTouched) {
      const inferred = inferScoreFailed(nextScore);
      if (inferred !== null) setIsFailed(inferred);
      else if (!nextScore.trim() && !isEdit) setIsFailed(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTerm = term.trim();
    const cleanName = courseName.trim();
    const parsedCredits = Number.parseFloat(credits);
    if (!cleanTerm) return setFormError("请填写所属学期（例如：2025-2026学年第二学期）");
    if (!cleanName) {
      setFormError("请填写课程名称");
      nameInputRef.current?.focus();
      return;
    }
    if (!Number.isFinite(parsedCredits) || parsedCredits < 0) {
      return setFormError("学分必须为大于等于 0 的有效数字");
    }

    const resolvedCategory = categorySelect === CUSTOM_CAT ? customCategory.trim() : categorySelect.trim();
    const cleanScore = score.trim();
    const inferred = inferScoreFailed(cleanScore);
    const failPayload: boolean | null = isFailed
      ? true
      : editingRow?.is_failed || editingRow?.auto_is_failed || inferred === true || failTouched
        ? false
        : cleanScore
          ? false
          : null;

    setFormError("");
    if (editingRow) {
      await onUpdate(editingRow.id, {
        term: cleanTerm,
        course_code: courseCode.trim(),
        course_name: cleanName,
        credits: parsedCredits,
        score: cleanScore,
        category_raw: resolvedCategory,
        is_failed: failPayload,
      });
    } else {
      await onCreate({
        term: cleanTerm,
        course_code: courseCode.trim() || undefined,
        course_name: cleanName,
        credits: parsedCredits,
        score: cleanScore || undefined,
        category_raw: resolvedCategory || undefined,
        is_failed: failPayload,
      });
    }
  };

  const fieldCls =
    "w-full h-9 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEdit ? "编辑已修课程记录" : "手动补录已修课程"}
      subtitle={
        isEdit
          ? "修改成绩、学分或挂科状态会持久保留，后续重新导入成绩单不会丢失手动调整"
          : "补录教务成绩单外的新增记录或重修成绩，保存后实时更新毕业学分进度"
      }
      size="md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        {formError && (
          <div role="alert" className="flex items-center gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-text">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="completed-modal-name" className="block text-xs font-medium text-ink">
              课程名称 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              ref={nameInputRef}
              id="completed-modal-name"
              type="text"
              required
              value={courseName}
              aria-invalid={Boolean(formError && !courseName.trim())}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="例如：概率论与数理统计、中级财务会计I"
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="completed-modal-term" className="block text-xs font-medium text-ink">
              所属学期 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="completed-modal-term"
              type="text"
              required
              list={termListId}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="例如：2025-2026学年第二学期"
              className={fieldCls}
            />
            <datalist id={termListId}>
              {termOptions.map((t) => <option key={t} value={t} />)}
            </datalist>
          </div>

          <div className="space-y-1">
            <label htmlFor="completed-modal-code" className="block text-xs font-medium text-ink-secondary">
              课程代码
            </label>
            <input
              id="completed-modal-code"
              type="text"
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
              placeholder="可留空，填写可关联选课重修"
              autoCorrect="off"
              spellCheck={false}
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="completed-modal-credits" className="block text-xs font-medium text-ink">
              课程学分 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="completed-modal-credits"
              type="number"
              min="0"
              max="30"
              step="0.5"
              required
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              className={cn(fieldCls, "font-mono tabular-nums")}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="completed-modal-score" className="block text-xs font-medium text-ink-secondary">
              成绩
            </label>
            <input
              id="completed-modal-score"
              type="text"
              value={score}
              onChange={(e) => handleScoreChange(e.target.value)}
              placeholder="如 88 / 良好 / 55，留空为待出分"
              className={fieldCls}
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="completed-modal-category" className="block text-xs font-medium text-ink-secondary">
              归属毕业板块 / 课程类别
            </label>
            <select
              id="completed-modal-category"
              value={categorySelect}
              onChange={(e) => setCategorySelect(e.target.value)}
              className={fieldCls}
            >
              <option value="">自动识别 / 未归类</option>
              {uniqueCategories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              <option value={CUSTOM_CAT}>自定义类别...</option>
            </select>
            {categorySelect === CUSTOM_CAT && (
              <input
                type="text"
                aria-label="自定义毕业板块名称"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="输入自定义课程类别或毕业要求板块名称"
                className={cn(fieldCls, "mt-2")}
              />
            )}
          </div>
        </div>

        <div className={cn("rounded-xl border p-3 transition-colors", isFailed ? "border-danger-border bg-danger-soft/35" : "border-line bg-subtle/40")}>
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isFailed}
              onChange={(e) => {
                setFailTouched(true);
                setIsFailed(e.target.checked);
              }}
              className="mt-0.5 h-4 w-4 rounded border-line-default accent-danger"
            />
            <span className="space-y-0.5">
              <span className={cn("block text-xs font-semibold", isFailed ? "text-danger-text" : "text-ink")}>
                标记为挂科（未获得学分）
              </span>
              <span className="block text-[11px] text-ink-tertiary leading-relaxed">
                勾选后该记录实得学分记为 0，不计入毕业已修学分，并在「查选课」中显示「曾挂科·待重修」提示。
              </span>
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>取消</Button>
          <Button type="submit" variant="primary" size="sm" loading={submitting}>
            {isEdit ? "保存修改" : "确认补录"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
