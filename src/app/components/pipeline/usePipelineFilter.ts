import { useState, type Dispatch, type SetStateAction } from "react";
import { useInput } from "ink";
import { isChord } from "../../hooks/keyboard/keys";

export const usePipelineFilter = ({
  active, value, setValue, onLockChange, onStart, onCancel, onApply,
}: {
  active: boolean;
  value: string;
  setValue: Dispatch<SetStateAction<string>>;
  onLockChange: (locked: boolean) => void;
  onStart?: () => void;
  onCancel?: () => void;
  onApply?: () => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [restore, setRestore] = useState("");
  const open = () => {
    setRestore(value);
    onStart?.();
    setEditing(true);
    onLockChange(true);
  };
  useInput((input, key) => {
    if (isChord(input, key)) return;
    if (key.escape) {
      setValue(restore);
      onCancel?.();
      setEditing(false);
      onLockChange(false);
    } else if (key.return) {
      setValue((current) => current.trim());
      onApply?.();
      setEditing(false);
      onLockChange(false);
    } else if (key.backspace || key.delete) setValue((current) => current.slice(0, -1));
    else if (!key.ctrl && !key.meta && input) setValue((current) => current + input);
  }, { isActive: active && editing });
  return { editing, open };
};
