import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * Last line of defense: without this, ANY uncaught render error anywhere in
 * the app (a null field from an API response, a bad prop, anything) unmounts
 * the entire React tree and leaves a totally blank white page with no
 * explanation — exactly what happened when UserPhoneSearch crashed on a
 * search result with no phone number on file. That specific bug is fixed at
 * the source, but this boundary means the NEXT unknown one shows a real
 * "something went wrong, reload" screen instead of blank white, no matter
 * where in the tree it happens.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('Uncaught render error', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gray-50 dark:bg-gray-800 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-8 text-center space-y-4 shadow-xl">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto text-error-700 dark:text-error-500">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-extrabold text-gray-800 dark:text-white/90">Nimadir noto'g'ri ketdi</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Kutilmagan xatolik yuz berdi. Sahifani qayta yuklab ko'ring — muammo davom etsa, administratorga xabar bering.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-3 px-6 rounded-xl bg-error-600 dark:bg-error-600 text-white font-bold text-sm hover:bg-error-700 transition-colors flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Sahifani qayta yuklash
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
