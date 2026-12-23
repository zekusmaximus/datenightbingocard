// Settings: plain and short. The everyday things first, the rare and the drastic last.
import { Navigate } from 'react-router-dom';
import { offlineNotices } from '@/components/join/offlineNotice';
import { Page } from '@/components/Page';
import { CardSection, OpeningSection, PhoneSection, PhotosSection, StepSection } from '@/components/settings/basics';
import { KeepCopySection, LeaveSection, NewCodeSection, StartOverSection } from '@/components/settings/keeping';
import { lineageOf, previousBoard } from '@/lib/cards';
import { skinFor } from '@/lib/skin';
import { useActiveBoard, useCard } from '@/stores/card';
import '@/components/settings/settings.css';

export default function SettingsScreen() {
  const board = useActiveBoard();
  const boards = useCard((s) => s.boards);
  const schemaReady = useCard((s) => s.schemaReady);

  if (!board) return <Navigate to="/" replace />;

  const chain = lineageOf(boards, board.id);
  const isNewest = chain.length > 0 && chain[chain.length - 1].id === board.id;
  const earlier = previousBoard(boards, board);
  const schemaNotice = schemaReady ? null : offlineNotices({ offline: false, unsent: 0, schemaReady }).find((line) => line.key === 'schema');

  return (
    <Page title="Settings" className="settings-paper">
      <CardSection board={board} />
      <PhoneSection board={board} />
      <StepSection />
      <PhotosSection board={board} />
      {earlier && skinFor(board) === 'hall' && <OpeningSection board={board} />}
      <KeepCopySection />
      <NewCodeSection board={board} />
      {/* Not once next year's card has been started: this one is what its opening looks back on. */}
      {isNewest && board.archived_at === null && board.next_started_at === null && <StartOverSection board={board} hasEarlierCard={earlier !== null} />}
      <LeaveSection board={board} />
      <footer className="border-t-2 border-hall pt-4">
        <p className="t-caption text-ink-soft">Date Bingo</p>
        {schemaNotice && <p className="t-caption mt-1 text-ink-soft">{schemaNotice.text}</p>}
      </footer>
    </Page>
  );
}
