import { Paper, Typography } from "@mui/material";
import { AppIcon, type IconName } from "@/components/atoms/app-icon";

type StatCardProps = {
  icon: IconName;
  label: string;
  value: string;
  accent: "mint" | "blue" | "orange";
  footnote: string;
};

export function StatCard({
  icon,
  label,
  value,
  accent,
  footnote,
}: StatCardProps) {
  return (
    <Paper component="article" className="stat-card">
      <div className="stat-card-top">
        <span className={`stat-icon stat-icon-${accent}`}>
          <AppIcon name={icon} size={18} />
        </span>
        <span className="stat-period">ESTA SEMANA</span>
      </div>
      <Typography component="div" className="stat-value">
        {value}
      </Typography>
      <Typography component="div" className="stat-label">
        {label}
      </Typography>
      <div className="stat-footnote">
        <span className={`stat-footnote-dot stat-footnote-${accent}`} />
        {footnote}
      </div>
    </Paper>
  );
}
