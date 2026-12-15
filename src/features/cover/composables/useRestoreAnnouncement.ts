import { onMounted, ref, type Ref } from 'vue';

export const RESTORE_ANNOUNCEMENT_TEXT = 'បានស្ដារសេចក្តីព្រាងដែលបានរក្សាទុក';

export function useRestoreAnnouncement(restored: Ref<boolean>): Ref<string> {
  const restoreAnnouncement = ref('');
  onMounted(() => {
    if (restored.value) {
      restoreAnnouncement.value = RESTORE_ANNOUNCEMENT_TEXT;
    }
  });
  return restoreAnnouncement;
}
