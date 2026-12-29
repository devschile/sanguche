import { ImageResponse } from 'next/og';

export const alt = 'Sánguche — Planificador de Vacaciones y Feriados en Chile';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'radial-gradient(circle at 20% 0%, #e9e1f7 0%, #f6f3fa 52%, #f4e3ec 100%)',
          color: '#1c1433',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div
            style={{
              width: '72px',
              height: '72px',
              borderRadius: '18px',
              backgroundColor: '#b45b38',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
              padding: '14px',
            }}
          >
            <div
              style={{
                width: '44px',
                height: '10px',
                borderRadius: '5px',
                backgroundColor: '#f6f3fa',
              }}
            />
            <div
              style={{
                width: '36px',
                height: '10px',
                borderRadius: '5px',
                backgroundColor: '#2dd4bf',
              }}
            />
            <div
              style={{
                width: '44px',
                height: '10px',
                borderRadius: '5px',
                backgroundColor: '#f6f3fa',
              }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '14px' }}>
            <span style={{ fontSize: '42px', fontWeight: 700, color: '#1c1433' }}>Sánguche</span>
            <span style={{ fontSize: '26px', fontWeight: 600, color: '#0f766e' }}>devsChile</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: '64px',
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: '#1c1433',
            }}
          >
            Planifica tus vacaciones y feriados en Chile
          </div>
          <div
            style={{
              fontSize: '28px',
              lineHeight: 1.35,
              color: 'rgba(28, 20, 51, 0.72)',
            }}
          >
            Encuentra los mejores sánguches según tu jornada, turnos, región y feriados remotos.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid rgba(28, 20, 51, 0.12)',
            paddingTop: '24px',
            fontSize: '24px',
            fontWeight: 600,
          }}
        >
          <span style={{ color: '#0f766e' }}>sanguche.devschile.cl</span>
          <span style={{ color: 'rgba(28, 20, 51, 0.68)' }}>2027 · 2028 · Sin login</span>
        </div>
      </div>
    ),
    size,
  );
}
