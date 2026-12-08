import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Copy, Sun } from 'lucide-react';
import { logError, shortStack } from '../lib/errors';
import { Button, Card } from './ui';

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

interface Props {
  screen: string;
  onHome: () => void;
  children: ReactNode;
}

/** Around each screen: a crash shows a calm card instead of a white page. */
export class ErrorBoundary extends Component<Props, { error: Error | null; component: string; copied: boolean }> {
  state = { error: null as Error | null, component: '', copied: false };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ component: shortStack(info.componentStack ?? '', 6) });
    logError('render', error, this.props.screen);
  }

  details() {
    const e = this.state.error;
    return [
      `Screen: ${this.props.screen}`,
      `When: ${new Date().toLocaleString('en-GB')}`,
      `Error: ${e?.message ?? ''}`,
      shortStack(e?.stack, 10),
      this.state.component ? `Components:${this.state.component}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-xl px-4 pt-safe pb-28">
        <Card className="mt-8 space-y-3">
          <h2 className="text-[22px]">This screen hit an error</h2>
          <p className="text-[15px] text-ink-soft">Nothing you saved is lost. It's written to the diagnostics log, so it can be fixed.</p>
          <p className="break-words rounded-xl bg-washi px-3 py-2 font-mono text-[12px] text-ink-faint">{this.state.error.message}</p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={this.props.onHome}>
              <Sun size={18} /> Back to Today
            </Button>
            <Button
              kind="outline"
              className="flex-1"
              onClick={() => void copy(this.details()).then((ok) => this.setState({ copied: ok }))}
            >
              <Copy size={18} /> {this.state.copied ? 'Copied' : 'Copy details'}
            </Button>
          </div>
        </Card>
      </div>
    );
  }
}
