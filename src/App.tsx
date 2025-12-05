import { Layout } from './components/layout/Layout';
import { useAppStore } from './stores/appStore';
import { HomePage } from './features/home/HomePage';
import { RingtonePage } from './features/ringtone/RingtonePage';
import { MixerPage } from './features/mixer/MixerPage';
import { LooperPage } from './features/looper/LooperPage';

function App() {
  const mode = useAppStore((state) => state.mode);

  const renderPage = () => {
    switch (mode) {
      case 'home':
        return <HomePage />;
      case 'ringtone':
        return <RingtonePage />;
      case 'mixer':
        return <MixerPage />;
      case 'looper':
        return <LooperPage />;
      default:
        return <HomePage />;
    }
  };

  // Hide header on home page for cleaner look
  const showHeader = mode !== 'home';

  return (
    <Layout showHeader={showHeader}>
      {renderPage()}
    </Layout>
  );
}

export default App;
