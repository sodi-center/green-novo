import { IonCard, IonCardContent, IonCardHeader, IonCardSubtitle, IonCardTitle, IonChip, IonIcon, IonLabel, IonList, IonItem, IonSelect, IonSelectOption, IonCheckbox } from '@ionic/react';
import { eyeOutline, cutOutline, flowerOutline, warningOutline, chatbubbleEllipsesOutline } from 'ionicons/icons';
import { DiaryEntry, DiaryPlant } from './api';
import './diary.css';

// build: K7D4B7

export const entryKindMeta: Record<string, { label: string; icon: string; color: string }> = {
  observation: { label: 'Наблюдение', icon: eyeOutline, color: 'tertiary' },
  care: { label: 'Уход', icon: cutOutline, color: 'primary' },
  phenophase: { label: 'Фенофаза', icon: flowerOutline, color: 'success' },
};

export function DiaryEntryCard({ entry, footer, onClick }: {
  entry: DiaryEntry;
  footer?: React.ReactNode;
  onClick?: () => void;
}) {
  const meta = entryKindMeta[entry.entry_kind] || entryKindMeta.observation;

  return (
    <IonCard
      button={!!onClick}
      onClick={onClick}
      color={entry.has_problem ? 'light' : undefined}
      style={entry.has_problem ? { borderLeft: '6px solid var(--ion-color-danger)' } : undefined}
    >
      <IonCardHeader>
        <IonCardSubtitle>{entry.event_date} · {entry.plant_name}</IonCardSubtitle>
        <IonCardTitle>
          <IonChip color={meta.color} outline>
            <IonIcon aria-hidden="true" icon={meta.icon} />
            <IonLabel>{meta.label}</IonLabel>
          </IonChip>
        </IonCardTitle>
      </IonCardHeader>
      <IonCardContent>
        {entry.has_problem && (
          <p className="diary-problem">
            <IonIcon aria-hidden="true" icon={warningOutline} />
            <span>Проблема: {entry.problem_type || 'без описания'}</span>
          </p>
        )}
        {entry.fertilizer_name && <p className="diary-meta">Удобрение: {entry.fertilizer_name}</p>}
        {entry.phenophase_name && <p className="diary-meta">Новая фенофаза: {entry.phenophase_name}</p>}
        {entry.comment && <p className="diary-comment">{entry.comment}</p>}

        {entry.photos?.length > 0 && (
          <div className="diary-photos">
            {entry.photos.map((photo) => (
              <img key={photo.id} src={photo.file_key} alt="Фото записи" />
            ))}
          </div>
        )}

        {entry.recommendations?.length > 0 && (
          <div className="diary-recommendations">
            <p className="diary-recommendations__title">
              <IonIcon aria-hidden="true" icon={chatbubbleEllipsesOutline} />
              <span>Рекомендации учителя</span>
            </p>
            {entry.recommendations.map((rec) => (
              <p key={rec.id} className="diary-recommendations__item">{rec.text}</p>
            ))}
          </div>
        )}
        {footer}
      </IonCardContent>
    </IonCard>
  );
}

export function DiaryFilters({ plants, plant, kind, onlyProblems, onChange }: {
  plants: DiaryPlant[];
  plant: string;
  kind: string;
  onlyProblems: boolean;
  onChange: (next: { plant: string; kind: string; onlyProblems: boolean }) => void;
}) {
  return (
    <IonList inset>
      <IonItem>
        <IonSelect label="Растение" labelPlacement="stacked" interface="popover" value={plant}
          onIonChange={(e) => onChange({ plant: e.detail.value, kind, onlyProblems })}>
          <IonSelectOption value="">Все растения</IonSelectOption>
          {plants.map((p) => <IonSelectOption key={p.id} value={p.id.toString()}>{p.name}</IonSelectOption>)}
        </IonSelect>
      </IonItem>
      <IonItem>
        <IonSelect label="Тип записи" labelPlacement="stacked" interface="popover" value={kind}
          onIonChange={(e) => onChange({ plant, kind: e.detail.value, onlyProblems })}>
          <IonSelectOption value="">Все типы</IonSelectOption>
          <IonSelectOption value="observation">Наблюдение</IonSelectOption>
          <IonSelectOption value="care">Уход</IonSelectOption>
          <IonSelectOption value="phenophase">Фенофаза</IonSelectOption>
        </IonSelect>
      </IonItem>
      <IonItem lines="none">
        <IonCheckbox checked={onlyProblems} onIonChange={(e) => onChange({ plant, kind, onlyProblems: e.detail.checked })}>
          Только с проблемами
        </IonCheckbox>
      </IonItem>
    </IonList>
  );
}