import { act } from "react";
import { createRoot } from "react-dom/client";
import type * as UseAskToUploadModule from "components/apps/FilesToUpdate/useAskToUpload";
import type * as AppsLoaderModule from "components/system/Apps/AppsLoader";
import type * as DesktopModule from "components/system/Desktop";
import type * as CornerModule from "components/system/Desktop/Corner";
import type * as TaskbarModule from "components/system/Taskbar";
import type * as UseBackgroundInstalls from "hooks/useBackgroundInstalls";
import type * as UseGlobalErrorHandler from "hooks/useGlobalErrorHandler";
import type * as UseGlobalKeyboardShortcuts from "hooks/useGlobalKeyboardShortcuts";
import type * as UseIFrameFocuser from "hooks/useIFrameFocuser";
import type * as UseInstalledApps from "hooks/useInstalledApps";
import type * as UseMessengerCleanup from "hooks/useMessengerCleanup";
import type * as UseRestoredShortcuts from "hooks/useRestoredShortcuts";
import type * as UseUploadsHistory from "hooks/useUploadsHistory";
import type * as UseUrlLoader from "hooks/useUrlLoader";
import Index from "pages/index";


const mockAskToUpload = jest.fn();

jest.mock<Partial<typeof UseAskToUploadModule>>(
  "components/apps/FilesToUpdate/useAskToUpload",
  () => ({
    __esModule: true,
    default: () => {
      mockAskToUpload();
    },
  })
);
jest.mock<Partial<typeof AppsLoaderModule>>(
  "components/system/Apps/AppsLoader",
  () => ({
    __esModule: true,
    default: (): React.JSX.Element => <i />,
  })
);
jest.mock<Partial<typeof DesktopModule>>("components/system/Desktop", () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
jest.mock<Partial<typeof CornerModule>>(
  "components/system/Desktop/Corner",
  () => ({
    __esModule: true,
    default: ((): React.JSX.Element => (
      <i />
    )) as unknown as typeof CornerModule.default,
  })
);
jest.mock<Partial<typeof TaskbarModule>>("components/system/Taskbar", () => ({
  __esModule: true,
  default: (): React.JSX.Element => <nav />,
}));
jest.mock<Partial<typeof UseBackgroundInstalls>>(
  "hooks/useBackgroundInstalls",
  () => ({ __esModule: true, default: jest.fn() })
);
jest.mock<Partial<typeof UseGlobalErrorHandler>>(
  "hooks/useGlobalErrorHandler",
  () => ({ __esModule: true, default: jest.fn() })
);
jest.mock<Partial<typeof UseGlobalKeyboardShortcuts>>(
  "hooks/useGlobalKeyboardShortcuts",
  () => ({ __esModule: true, default: jest.fn() })
);
jest.mock<Partial<typeof UseIFrameFocuser>>("hooks/useIFrameFocuser", () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock<Partial<typeof UseInstalledApps>>("hooks/useInstalledApps", () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock<Partial<typeof UseMessengerCleanup>>(
  "hooks/useMessengerCleanup",
  () => ({ __esModule: true, default: jest.fn() })
);
jest.mock<Partial<typeof UseRestoredShortcuts>>(
  "hooks/useRestoredShortcuts",
  () => ({ __esModule: true, default: jest.fn() })
);
jest.mock<Partial<typeof UseUploadsHistory>>("hooks/useUploadsHistory", () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock<Partial<typeof UseUrlLoader>>("hooks/useUrlLoader", () => ({
  __esModule: true,
  default: jest.fn(),
}));

describe("the desktop's page", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  it("asks about the user's files as they change", () => {
    const root = createRoot(document.createElement("div"));

    act(() => root.render(<Index />));
    act(() => root.unmount());

    expect(mockAskToUpload).toHaveBeenCalledWith();
  });
});
