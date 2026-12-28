// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// In Node-hosted jsdom tests, pnpm resolves @lit/react to its "node" SSR stub (which skips
// useLayoutEffect property & event binding). Replicate @lit/react's browser createComponent so
// genuine @devschile/chucao custom elements receive all DOM properties and custom event listeners.
vi.mock('@stencil/react-output-target/runtime', () => ({
  createComponent: <TElement extends HTMLElement>({
    tagName,
    events = {},
    defineCustomElement,
  }: {
    tagName: string;
    elementClass: unknown;
    react: typeof React;
    events?: Record<string, string>;
    defineCustomElement?: () => void;
  }) => {
    defineCustomElement?.();
    const eventKeys = new Set(Object.keys(events));

    const Wrapper = forwardRef<TElement, Record<string, unknown>>((props, forwardedRef) => {
      const elementRef = useRef<TElement | null>(null);
      const listenersRef = useRef<Map<string, EventListener>>(new Map());

      const { children, className, style, ...rest } = props;
      const attrs: Record<string, unknown> = {};
      const customProps: Record<string, unknown> = {};

      for (const [key, value] of Object.entries(rest)) {
        if (
          key.startsWith('data-') ||
          key.startsWith('aria-') ||
          key === 'id' ||
          key === 'slot' ||
          key === 'role'
        ) {
          attrs[key] = value;
        } else {
          customProps[key] = value;
        }
      }

      useLayoutEffect(() => {
        const el = elementRef.current;
        if (!el) {
          return;
        }
        const record = el as unknown as Record<string, unknown>;
        const activeListeners = listenersRef.current;

        for (const [key, value] of Object.entries(customProps)) {
          if (eventKeys.has(key)) {
            const eventName = events[key];
            const prev = activeListeners.get(eventName);
            if (prev) {
              el.removeEventListener(eventName, prev);
              activeListeners.delete(eventName);
            }
            if (typeof value === 'function') {
              const listener = value as EventListener;
              el.addEventListener(eventName, listener);
              activeListeners.set(eventName, listener);
            }
          } else {
            record[key] = value;
          }
        }
      });

      const mergedRef = useCallback(
        (node: TElement | null) => {
          elementRef.current = node;
          if (typeof forwardedRef === 'function') {
            forwardedRef(node);
          } else if (forwardedRef) {
            forwardedRef.current = node;
          }
        },
        [forwardedRef],
      );

      return React.createElement(
        tagName,
        {
          ...attrs,
          className: typeof className === 'string' ? className : undefined,
          style: style as React.CSSProperties | undefined,
          ref: mergedRef,
        },
        children as React.ReactNode,
      );
    });

    Wrapper.displayName = tagName;
    return Wrapper;
  },
}));

import { Footer } from '@/components/Footer';
import { PlannerApp } from '@/components/PlannerApp';
import { encodePlanToHash, getStorageKey, saveStoredProfile } from '@/engine';
import { initAnalytics, trackEvent } from '@/lib/analytics';
import { captureError, initMonitoring } from '@/lib/monitoring';
import { DEFAULT_PLANNER_PROFILE } from '@/types';

interface ChStatPropsElement extends HTMLElement {
  label?: string;
  value?: string;
  hint?: string;
}

interface ChSelectPropsElement extends HTMLElement {
  value?: string;
}

interface ChSwitchPropsElement extends HTMLElement {
  checked?: boolean;
}

interface ChNumberInputPropsElement extends HTMLElement {
  value?: string;
}

beforeAll(() => {
  if (typeof HTMLElement !== 'undefined' && !('attachInternals' in HTMLElement.prototype)) {
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
      configurable: true,
      writable: true,
      value: () => ({
        setFormValue: () => undefined,
        setValidity: () => undefined,
      }),
    });
  }
});

function dispatchChEvent<T>(element: Element, eventName: string, detail: T): void {
  act(() => {
    element.dispatchEvent(new CustomEvent(eventName, { detail, bubbles: true, composed: true }));
  });
}

describe('PlannerApp Spanish (es-CL) UI integration', () => {
  const writeTextMock = vi.fn<(text: string) => Promise<void>>();
  const createObjectUrlMock = vi.fn<(obj: Blob | MediaSource) => string>();
  const revokeObjectUrlMock = vi.fn<(url: string) => void>();
  let capturedBlobs: Blob[] = [];

  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/2027');
    capturedBlobs = [];

    writeTextMock.mockReset();
    writeTextMock.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    createObjectUrlMock.mockReset();
    createObjectUrlMock.mockImplementation((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) {
        capturedBlobs.push(obj);
      }
      return 'blob:sanguche-test';
    });
    revokeObjectUrlMock.mockReset();

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders 2027 Spanish planner, KPIs, Top Sánguches, 12 months, and mandatory legal disclaimer', () => {
    render(
      <>
        <PlannerApp year={2027} />
        <Footer />
      </>,
    );

    expect(screen.getByText('Top Sánguches 2027')).toBeInTheDocument();
    expect(screen.getByText('Calendario interactivo 2027')).toBeInTheDocument();
    expect(screen.getByText('Enero')).toBeInTheDocument();
    expect(screen.getByText('Diciembre')).toBeInTheDocument();

    const ptoUsedStat = screen.getByTestId('kpi-pto-used') as ChStatPropsElement;
    expect(ptoUsedStat.label).toBe('Días pedidos');
    expect(Number(ptoUsedStat.value)).toBeGreaterThan(0);

    const multiplierStat = screen.getByTestId('kpi-multiplier') as ChStatPropsElement;
    expect(multiplierStat.label).toBe('Multiplicador');
    expect(multiplierStat.value).toMatch(/^\d+\.\d×$/u);

    expect(
      screen.getByText(
        'Basado en la legislación chilena vigente. El Congreso puede aprobar feriados puente adicionales.',
      ),
    ).toBeInTheDocument();
  });

  it('switches optimization modes (Solo sánguches puros & Recarga distribuida) and updates KPIs', async () => {
    render(<PlannerApp year={2027} />);

    const modeSelect = screen.getByTestId('select-mode') as ChSelectPropsElement;
    expect(modeSelect.value).toBe('max-multiplier');

    dispatchChEvent(modeSelect, 'chChange', 'pure-sandwiches');
    await waitFor(() => {
      expect(modeSelect.value).toBe('pure-sandwiches');
    });

    const ptoUsedStat = screen.getByTestId('kpi-pto-used') as ChStatPropsElement;
    const pureUsed = Number(ptoUsedStat.value);
    expect(pureUsed).toBeGreaterThan(0);
    expect(pureUsed).toBeLessThanOrEqual(15);

    dispatchChEvent(modeSelect, 'chChange', 'distributed');
    await waitFor(() => {
      expect(modeSelect.value).toBe('distributed');
    });

    const freeDaysStat = screen.getByTestId('kpi-free-days') as ChStatPropsElement;
    expect(Number(freeDaysStat.value)).toBeGreaterThan(0);
  });

  it('activates regional holiday (CL-AP Jun 7) and Feriado Bancario (Dec 31) toggles on calendar', async () => {
    const { container } = render(<PlannerApp year={2027} />);

    const jun7Button = container.querySelector('button[data-date="2027-06-07"]');
    const dec31Button = container.querySelector('button[data-date="2027-12-31"]');
    expect(jun7Button?.getAttribute('data-category')).not.toBe('holiday-regional');
    expect(dec31Button?.getAttribute('data-category')).not.toBe('holiday-bank');

    const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
    dispatchChEvent(regionSelect, 'chChange', 'CL-AP');

    await waitFor(() => {
      expect(regionSelect.value).toBe('CL-AP');
      expect(
        container.querySelector('button[data-date="2027-06-07"]')?.getAttribute('data-category'),
      ).toBe('holiday-regional');
    });

    const bankSwitch = screen.getByTestId('switch-bank-holiday') as ChSwitchPropsElement;
    dispatchChEvent(bankSwitch, 'chChange', true);

    await waitFor(() => {
      expect(bankSwitch.checked).toBe(true);
      expect(
        container.querySelector('button[data-date="2027-12-31"]')?.getAttribute('data-category'),
      ).toBe('holiday-bank');
    });
  });

  it('applies and removes a Top Sánguche card via 1-click actions', async () => {
    const smallBudget = { ...DEFAULT_PLANNER_PROFILE(2027), legalDays: 5 };
    saveStoredProfile(smallBudget, localStorage);

    const { container } = render(<PlannerApp year={2027} />);

    await waitFor(() => {
      const usedStat = screen.getByTestId('kpi-pto-used') as ChStatPropsElement;
      expect(Number(usedStat.value)).toBeLessThanOrEqual(5);
    });

    const grid = screen.getByTestId('top-sandwiches-grid');
    const cards = Array.from(grid.children);
    const applyCard = cards.find((card) =>
      card.querySelector('ch-button')?.textContent?.includes('Aplicar este sánguche'),
    );
    expect(applyCard).toBeDefined();

    const applyCardTestId = applyCard!.getAttribute('data-testid')!;
    // Extract exact ISO PTO dates from testid: sandwich-card-sandwich-YYYY-MM-DD-YYYY-MM-DD-YYYY-MM-DD_...
    const ptoDateSegment = applyCardTestId.replace(
      /^sandwich-card-sandwich-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}-/u,
      '',
    );
    const ptoDates = ptoDateSegment.split('_');
    expect(ptoDates.length).toBeGreaterThan(0);

    for (const date of ptoDates) {
      expect(
        container.querySelector(`button[data-date="${date}"]`)?.getAttribute('aria-pressed'),
      ).toBe('false');
    }

    const applyButton = applyCard!.querySelector('ch-button')!;
    dispatchChEvent(applyButton, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      const card = screen.getByTestId(applyCardTestId);
      expect(card.querySelector('ch-button')?.textContent?.trim()).toBe('Quitar');
      for (const date of ptoDates) {
        expect(
          container.querySelector(`button[data-date="${date}"]`)?.getAttribute('aria-pressed'),
        ).toBe('true');
      }
    });

    const removeButton = screen.getByTestId(applyCardTestId).querySelector('ch-button')!;
    dispatchChEvent(removeButton, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      for (const date of ptoDates) {
        expect(
          container.querySelector(`button[data-date="${date}"]`)?.getAttribute('aria-pressed'),
        ).toBe('false');
      }
    });
  });

  it('toggles PTO when clicking a working day on the calendar and recalculates KPIs', async () => {
    const { container } = render(<PlannerApp year={2027} />);

    // 2027-02-10 is Wednesday, non-holiday
    const targetDay = container.querySelector<HTMLButtonElement>('button[data-date="2027-02-10"]');
    expect(targetDay).not.toBeNull();
    const initiallyPressed = targetDay!.getAttribute('aria-pressed');

    fireEvent.click(targetDay!);

    await waitFor(() => {
      const updated = container.querySelector<HTMLButtonElement>('button[data-date="2027-02-10"]');
      expect(updated?.getAttribute('aria-pressed')).toBe(
        initiallyPressed === 'true' ? 'false' : 'true',
      );
    });
  });

  it('executes share hash, .ics download, Slack/email request copy, and reset actions', async () => {
    render(<PlannerApp year={2027} />);

    const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
    dispatchChEvent(regionSelect, 'chChange', 'CL-AP');
    await waitFor(() => {
      expect(regionSelect.value).toBe('CL-AP');
    });

    const exportBar = screen.getByTestId('export-bar');
    const buttons = Array.from(exportBar.querySelectorAll('ch-button'));
    const shareBtn = buttons.find((b) => b.textContent?.includes('Compartir enlace'));
    const icsBtn = buttons.find((b) => b.textContent?.includes('Descargar .ics'));
    const copyBtn = buttons.find((b) => b.textContent?.includes('Copiar solicitud'));
    const resetBtn = buttons.find((b) => b.textContent?.includes('Restablecer'));

    expect(shareBtn).toBeDefined();
    expect(icsBtn).toBeDefined();
    expect(copyBtn).toBeDefined();
    expect(resetBtn).toBeDefined();

    // Share link
    dispatchChEvent(shareBtn!, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(window.location.hash.startsWith('#plan=')).toBe(true);
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('#plan='));
    });

    // Download .ics
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    dispatchChEvent(icsBtn!, 'chClick', new MouseEvent('click'));
    expect(createObjectUrlMock).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlobs).toHaveLength(1);
    const icsText = await capturedBlobs[0].text();
    expect(icsText).toContain('BEGIN:VCALENDAR');
    expect(icsText).toContain('END:VCALENDAR');

    // Copy PTO request
    dispatchChEvent(copyBtn!, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('Total a solicitar:'));
    });

    // Reset
    dispatchChEvent(resetBtn!, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(window.location.hash).toBe('');
      expect(localStorage.getItem(getStorageKey(2027))).toBeNull();
      expect(regionSelect.value).toBe('CL-RM');
    });
  });

  it('hydrates from URL #plan= hash with priority over localStorage and safely ignores corrupt hashes', async () => {
    const storedProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      region: 'CL-VS' as const,
      legalDays: 10,
    };
    saveStoredProfile(storedProfile, localStorage);

    const hashProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      region: 'CL-NB-CHILLAN' as const,
      legalDays: 20,
      includeBankHoliday: true,
    };
    window.history.replaceState(null, '', `/2027${encodePlanToHash(hashProfile)}`);

    const { container, unmount } = render(<PlannerApp year={2027} />);

    await waitFor(() => {
      const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
      expect(regionSelect.value).toBe('CL-NB-CHILLAN');
      expect(
        container.querySelector('button[data-date="2027-08-20"]')?.getAttribute('data-category'),
      ).toBe('holiday-regional');
      expect(
        container.querySelector('button[data-date="2027-12-31"]')?.getAttribute('data-category'),
      ).toBe('holiday-bank');
    });

    unmount();

    // Corrupt hash should fall back safely without throwing
    localStorage.clear();
    window.history.replaceState(null, '', '/2027#plan=%%%NOT_VALID_BASE64%%%');

    render(<PlannerApp year={2027} />);
    await waitFor(() => {
      const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
      expect(regionSelect.value).toBe('CL-RM');
    });
  });

  it('handles imperative ch-toast self-removal and caps active toasts at 3 without crashing React', async () => {
    render(<PlannerApp year={2027} />);

    const exportBar = screen.getByTestId('export-bar');
    const buttons = Array.from(exportBar.querySelectorAll('ch-button'));
    const icsBtn = buttons.find((b) => b.textContent?.includes('Descargar .ics'))!;
    const resetBtn = buttons.find((b) => b.textContent?.includes('Restablecer'))!;
    const toastRegion = screen.getByTestId('toast-region');

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    // Emit 4 toasts imperatively and verify max 3 active children are retained
    for (let i = 0; i < 4; i += 1) {
      dispatchChEvent(icsBtn, 'chClick', new MouseEvent('click'));
    }
    expect(toastRegion.querySelectorAll('ch-toast').length).toBe(3);

    // Simulate Chucao <ch-toast> dismiss(): emits chDismiss and removes itself from DOM
    const firstToast = toastRegion.querySelector('ch-toast')!;
    act(() => {
      firstToast.dispatchEvent(new CustomEvent('chDismiss', { bubbles: true, composed: true }));
      firstToast.remove();
    });
    expect(toastRegion.querySelectorAll('ch-toast').length).toBe(2);

    // Subsequent React state update + new toast must not throw NotFoundError: removeChild
    expect(() => {
      dispatchChEvent(resetBtn, 'chClick', new MouseEvent('click'));
    }).not.toThrow();
    expect(toastRegion.querySelectorAll('ch-toast').length).toBe(3);
  });

  it('remounts ChNumberInput on reset so programmatic reset clears stale draft state', async () => {
    render(<PlannerApp year={2027} />);

    const legalInputBefore = screen.getByTestId('input-legal-days') as ChNumberInputPropsElement;
    expect(legalInputBefore.value).toBe('15');

    dispatchChEvent(legalInputBefore, 'chInput', '22');
    await waitFor(() => {
      expect((screen.getByTestId('input-legal-days') as ChNumberInputPropsElement).value).toBe(
        '22',
      );
    });

    const exportBar = screen.getByTestId('export-bar');
    const resetBtn = Array.from(exportBar.querySelectorAll('ch-button')).find((b) =>
      b.textContent?.includes('Restablecer'),
    )!;
    dispatchChEvent(resetBtn, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      const legalInputAfter = screen.getByTestId('input-legal-days') as ChNumberInputPropsElement;
      expect(legalInputAfter).not.toBe(legalInputBefore);
      expect(legalInputAfter.value).toBe('15');
    });
  });

  it('keeps analytics and monitoring as silent no-ops without production secrets', () => {
    expect(() => initAnalytics()).not.toThrow();
    expect(() => trackEvent('plan_reset', { year: 2027 })).not.toThrow();
    expect(() => initMonitoring()).not.toThrow();
    expect(() => captureError(new Error('test error'), { year: 2027 })).not.toThrow();
  });

  it('defaults to light theme, toggles to dark mode, and persists preference in localStorage', async () => {
    render(<PlannerApp year={2027} />);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    const toDarkBtn = screen.getByRole('button', { name: 'Cambiar a tema oscuro' });
    fireEvent.click(toDarkBtn);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBeNull();
      expect(localStorage.getItem('sanguche:theme')).toBe('dark');
    });

    const toLightBtn = screen.getByRole('button', { name: 'Cambiar a tema claro' });
    fireEvent.click(toLightBtn);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(localStorage.getItem('sanguche:theme')).toBe('light');
    });
  });

  it('toggles starter preset chips in the split hero (Remoto EE.UU., Turnos 7×7, Bancario, Art. 70)', async () => {
    render(<PlannerApp year={2027} />);

    const remoteBtn = screen.getByRole('button', { name: 'Remoto EE.UU.' });
    const shiftBtn = screen.getByRole('button', { name: 'Turnos 7×7' });
    const bankBtn = screen.getByRole('button', { name: 'Bancario' });
    const art70Btn = screen.getByRole('button', { name: 'Art. 70' });

    expect(remoteBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(remoteBtn);
    await waitFor(() => {
      expect(remoteBtn.getAttribute('aria-pressed')).toBe('true');
    });

    fireEvent.click(shiftBtn);
    await waitFor(() => {
      expect(shiftBtn.getAttribute('aria-pressed')).toBe('true');
    });

    fireEvent.click(bankBtn);
    await waitFor(() => {
      expect(bankBtn.getAttribute('aria-pressed')).toBe('true');
      expect((screen.getByTestId('switch-bank-holiday') as ChSwitchPropsElement).checked).toBe(
        true,
      );
    });

    fireEvent.click(art70Btn);
    await waitFor(() => {
      expect(art70Btn.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByTestId('badge-art70')).toBeInTheDocument();
    });
  });

  it('renders featured Mejor jugada spotlight card outside top-sandwiches-grid and toggles it', async () => {
    const smallBudget = { ...DEFAULT_PLANNER_PROFILE(2027), legalDays: 5 };
    saveStoredProfile(smallBudget, localStorage);

    render(<PlannerApp year={2027} />);

    await waitFor(() => {
      expect(screen.getByTestId('featured-sandwich-card')).toBeInTheDocument();
    });

    const featured = screen.getByTestId('featured-sandwich-card');
    expect(screen.getByTestId('top-sandwiches-grid').contains(featured)).toBe(false);

    const actionButton = featured.querySelector('ch-button')!;
    const initialLabel = actionButton.textContent?.trim();
    dispatchChEvent(actionButton, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      const updatedLabel = screen
        .getByTestId('featured-sandwich-card')
        .querySelector('ch-button')
        ?.textContent?.trim();
      expect(updatedLabel).not.toBe(initialLabel);
    });
  });

  it('filters calendar months by planned breaks and restores all 12 months', async () => {
    render(<PlannerApp year={2027} />);

    expect(screen.getByText('Enero')).toBeInTheDocument();
    const breaksFilter = screen.getByRole('button', { name: /Con descansos \(/u });
    const allFilter = screen.getByRole('button', { name: 'Todos (12)' });

    expect(allFilter.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(breaksFilter);

    await waitFor(() => {
      expect(breaksFilter.getAttribute('aria-pressed')).toBe('true');
    });

    fireEvent.click(allFilter);
    await waitFor(() => {
      expect(allFilter.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByText('Enero')).toBeInTheDocument();
      expect(screen.getByText('Diciembre')).toBeInTheDocument();
    });
  });
});
