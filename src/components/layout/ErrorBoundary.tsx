import { CircleAlert, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui';

interface Props {
  children: ReactNode;
  /** Changing this clears the error, so moving to another page always works. */
  resetKey: string;
}

/** One broken page never takes the whole app down. Training data is already saved in the device. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('page crashed', error, info.componentStack);
  }

  override componentDidUpdate(before: Props): void {
    if (this.state.failed && before.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
        <CircleAlert size={44} className="mb-3 text-gold" aria-hidden />
        <h1 className="text-xl font-extrabold">تعذر عرض هذه الصفحة</h1>
        <p className="mt-1 mb-5 text-soft">تدريبك ومبارياتك محفوظة على جهازك. أعد التحميل وستعود الصفحة.</p>
        <Button variant="primary" size="lg" icon={RotateCcw} onClick={() => location.reload()}>
          أعد التحميل
        </Button>
      </div>
    );
  }
}
