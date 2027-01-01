import { forwardRef, useEffect, useState } from "react";
import type { ComponentPropsWithRef } from "react";

type Props = Omit<ComponentPropsWithRef<"input">, "type">;

const EyeIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const EyeOffIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
    <line x1="4" y1="4" x2="20" y2="20" />
  </svg>
);

const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput(
  { className, id, ...rest }: Props,
  ref,
) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const input = document.getElementById(id ?? "");
    const form = input?.closest("form") ?? null;
    const hide = () => setVisible(false);
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, [id]);

  return (
    <div className="relative">
      <input
        {...rest}
        id={id}
        ref={ref}
        type={visible ? "text" : "password"}
        autoCapitalize={visible ? "none" : rest.autoCapitalize}
        autoCorrect={visible ? "off" : rest.autoCorrect}
        spellCheck={visible ? false : rest.spellCheck}
        className={
          (className ?? "") + " w-full pr-11 [&::-ms-reveal]:hidden"
        }
      />
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-controls={id}
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-current opacity-70 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-current"
      >
        {visible ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
});

export default PasswordInput;
