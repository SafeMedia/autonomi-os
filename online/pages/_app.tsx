// eslint-disable-next-line import/no-unassigned-import
import "utils/polyfills";
// eslint-disable-next-line import/no-unassigned-import
import "styles/globals.css";
import { type AppProps } from "next/app";
import { ErrorBoundary } from "components/pages/ErrorBoundary";
import Metadata from "components/pages/Metadata";
import StyledApp from "components/pages/StyledApp";
import { WelcomeDialog } from "components/system/WelcomeDialog";
import { FileSystemProvider } from "contexts/fileSystem";
import { MenuProvider } from "contexts/menu";
import { ProcessProvider } from "contexts/process";
import { SessionProvider } from "contexts/session";
import { ViewportProvider } from "contexts/viewport";
import { installConnectionGuards } from "utils/connectionGuards";

if (typeof window === "object") installConnectionGuards(window);

const App: FC<AppProps> = ({ Component: Index, pageProps }) => (
  <ViewportProvider>
    <ProcessProvider>
      <FileSystemProvider>
        <SessionProvider>
          <ErrorBoundary>
            <Metadata />
            <StyledApp>
              <MenuProvider>
                <Index {...pageProps} />
              </MenuProvider>
              <WelcomeDialog />
            </StyledApp>
          </ErrorBoundary>
        </SessionProvider>
      </FileSystemProvider>
    </ProcessProvider>
  </ViewportProvider>
);

export default App;
