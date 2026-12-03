import { createTheme } from "@mui/material/styles";

export const theme = createTheme({
  palette: {
    mode: "light",
    primary: {
      main: "#c6f36b",
      contrastText: "#18211d",
    },
    secondary: {
      main: "#18211d",
    },
    background: {
      default: "#f5f6f2",
      paper: "#ffffff",
    },
    text: {
      primary: "#18211d",
      secondary: "#68746d",
    },
    divider: "#e8ebe6",
    error: {
      main: "#b42318",
    },
  },
  shape: {
    borderRadius: 12,
  },
  typography: {
    fontFamily: '"DM Sans", "Segoe UI", sans-serif',
    button: {
      fontWeight: 700,
      textTransform: "none",
    },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          minHeight: "100vh",
          backgroundColor: "#f5f6f2",
        },
      },
    },
    MuiButtonBase: {
      defaultProps: {
        disableRipple: true,
      },
    },
    MuiPaper: {
      defaultProps: {
        elevation: 0,
      },
    },
  },
});
