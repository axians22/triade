import { Link } from 'react-router';
import { buttonClass, Card } from '../../components/ui.tsx';
import { useChannel } from './ChannelScreen.tsx';
import { StartChannelForm } from './StartChannelForm.tsx';

/** The videos tab of a channel not started yet: start it without YouTube (ADR 0027), or connect. */
export function NotStarted({ title, text, label }: { title: string; text: string; label: string }) {
  const { niche, reload } = useChannel();
  return (
    <Card>
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-1 flex flex-col gap-4">
        <p className="text-sm text-muted">{text}</p>
        <StartChannelForm nicheId={niche.id} label={label} onStarted={reload} />
        <div>
          <Link to={`/channels/${niche.id}/settings`} className={buttonClass('secondary')}>
            Connect YouTube
          </Link>
        </div>
      </div>
    </Card>
  );
}
