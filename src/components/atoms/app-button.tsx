"use client";

import ButtonBase, { type ButtonBaseProps } from "@mui/material/ButtonBase";

type AppButtonProps = Omit<ButtonBaseProps, "component">;

export function AppButton(props: AppButtonProps) {
  return <ButtonBase {...props} />;
}
