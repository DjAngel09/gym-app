import { Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";

type PageHeadingProps = {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
};

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: PageHeadingProps) {
  return (
    <Stack className="page-heading" direction="row">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <Typography component="h1" variant="h4">
          {title}
        </Typography>
        {description && <Typography component="p">{description}</Typography>}
      </div>
      {action && <div className="heading-action">{action}</div>}
    </Stack>
  );
}
