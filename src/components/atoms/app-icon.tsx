import {
  AccessTimeRounded,
  AddRounded,
  ArrowForwardRounded,
  BarChartRounded,
  CalendarMonthRounded,
  CheckRounded,
  ChevronRightRounded,
  CloseRounded,
  DeleteOutlineRounded,
  EditRounded,
  FileDownloadOutlined,
  FileUploadOutlined,
  FitnessCenterRounded,
  HomeRounded,
  ImageOutlined,
  LogoutRounded,
  NotificationsNoneRounded,
  PlayArrowRounded,
  WifiRounded,
} from "@mui/icons-material";
import type { SvgIconProps } from "@mui/material/SvgIcon";

const icons = {
  home: HomeRounded,
  calendar: CalendarMonthRounded,
  chart: BarChartRounded,
  play: PlayArrowRounded,
  plus: AddRounded,
  arrow: ArrowForwardRounded,
  clock: AccessTimeRounded,
  check: CheckRounded,
  edit: EditRounded,
  trash: DeleteOutlineRounded,
  close: CloseRounded,
  dumbbell: FitnessCenterRounded,
  download: FileDownloadOutlined,
  upload: FileUploadOutlined,
  bell: NotificationsNoneRounded,
  wifi: WifiRounded,
  image: ImageOutlined,
  logout: LogoutRounded,
  chevron: ChevronRightRounded,
} as const;

export type IconName = keyof typeof icons;

type AppIconProps = Omit<SvgIconProps, "fontSize"> & {
  name: IconName;
  size?: number;
};

export function AppIcon({ name, size = 20, sx, ...props }: AppIconProps) {
  const IconComponent = icons[name];

  return (
    <IconComponent
      sx={{ fontSize: size, ...sx }}
      aria-hidden="true"
      {...props}
    />
  );
}
