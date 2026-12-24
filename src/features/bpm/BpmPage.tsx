import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/ui/Page';
import { Segmented } from '@/ui/Segmented';
import { MODES, useBpmStore } from './bpmStore';
import { DancePicker } from './components/DancePicker';
import { FilePanel } from './components/FilePanel';
import { MicrophonePanel } from './components/MicrophonePanel';
import { TapPanel } from './components/TapPanel';

const PANELS = { file: FilePanel, microphone: MicrophonePanel, tap: TapPanel };

export function BpmPage() {
  const { t } = useTranslation();
  const mode = useBpmStore((state) => state.mode);
  const Panel = PANELS[mode];
  return (
    <>
      <PageHeader title={t('bpm.title')} meta={t('bpm.explanation')} />
      <Segmented
        label={t('bpm.mode')}
        options={MODES.map((value) => ({ value, text: t(`bpm.modes.${value}`) }))}
        value={mode}
        onChange={(value) => useBpmStore.setState({ mode: value })}
        className="mb-5 max-w-xl [&>button]:px-2"
      />
      <DancePicker />
      {/* Al cambiar de modo se desmonta el anterior, y con él se suelta el micrófono. */}
      <Panel />
    </>
  );
}
