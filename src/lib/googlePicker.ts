declare global {
  interface Window {
    gapi?: {
      load: (name: string, options: { callback: () => void; onerror?: () => void }) => void;
    };
    google?: {
      picker?: {
        ViewId: {
          SPREADSHEETS: string;
          DOCS: string;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
        DocsView: new (viewId: string) => {
          setIncludeFolders: (include: boolean) => unknown;
          setMimeTypes: (mimeTypes: string) => unknown;
        };
        PickerBuilder: new () => {
          addView: (view: unknown) => unknown;
          setOAuthToken: (token: string) => unknown;
          setCallback: (cb: (data: PickerCallbackData) => void) => unknown;
          setOrigin: (origin: string) => unknown;
          setTitle: (title: string) => unknown;
          build: () => { setVisible: (visible: boolean) => void };
        };
      };
    };
  }
}

interface PickerDoc {
  id: string;
  name: string;
  mimeType?: string;
}

interface PickerCallbackData {
  action: string;
  docs?: PickerDoc[];
}

let pickerLoadPromise: Promise<void> | null = null;

function loadGooglePickerApi(): Promise<void> {
  if (window.google?.picker) {
    return Promise.resolve();
  }
  if (pickerLoadPromise) {
    return pickerLoadPromise;
  }

  pickerLoadPromise = new Promise<void>((resolve, reject) => {
    const initPicker = () => {
      if (!window.gapi) {
        reject(new Error('Google API loader tidak tersedia.'));
        return;
      }
      window.gapi.load('picker', {
        callback: () => {
          if (window.google?.picker) {
            resolve();
          } else {
            reject(new Error('Google Picker gagal diinisialisasi.'));
          }
        },
        onerror: () => reject(new Error('Gagal memuat modul Google Picker.')),
      });
    };

    const existing = document.querySelector('script[src="https://apis.google.com/js/api.js"]');
    if (existing) {
      if (window.gapi) {
        initPicker();
      } else {
        existing.addEventListener('load', initPicker, { once: true });
        existing.addEventListener(
          'error',
          () => reject(new Error('Gagal memuat script Google Picker.')),
          { once: true }
        );
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = initPicker;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error('Tidak dapat memuat Google Picker. Periksa koneksi internet Anda.'));
    };
    document.head.appendChild(script);
  });

  return pickerLoadPromise;
}

/**
 * Opens Google Picker filtered to Google Sheets so the user selects BECOMING_DATABASE directly.
 * Uses the in-memory OAuth token only (no developer key).
 */
export async function openSpreadsheetPicker(
  accessToken: string
): Promise<{ id: string; name: string } | null> {
  await loadGooglePickerApi();
  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker belum siap.');
  }

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise((resolve) => {
    const view = new pickerApi.DocsView(pickerApi.ViewId.SPREADSHEETS);
    view.setMimeTypes('application/vnd.google-apps.spreadsheet');

    const builder = new pickerApi.PickerBuilder();
    builder.addView(view);
    builder.setTitle('Pilih spreadsheet BECOMING_DATABASE');
    builder.setOAuthToken(accessToken);
    builder.setOrigin(pickerOrigin);
    builder.setCallback((data: PickerCallbackData) => {
      if (data.action === pickerApi.Action.PICKED && data.docs && data.docs.length > 0) {
        const picked = data.docs[0];
        resolve({ id: picked.id, name: picked.name });
      } else if (data.action === pickerApi.Action.CANCEL) {
        resolve(null);
      }
    });

    const picker = builder.build();
    picker.setVisible(true);
  });
}
