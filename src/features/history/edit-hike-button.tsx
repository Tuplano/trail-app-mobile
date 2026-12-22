import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { PencilSimple } from '@/components/ui/icons';
import type { Hike } from '@/db/hikes';
import { useColors } from '@/theme/use-colors';

import { EditHikeSheet } from './edit-hike-sheet';

/** "Edit hike": opens a sheet with its name and who can see it. */
export function EditHikeButton({ hike, shared }: { hike: Hike; shared: boolean }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        label="Edit hike"
        variant="secondary"
        icon={<PencilSimple size={18} color={colors.text} />}
        onPress={() => setOpen(true)}
      />
      {open && <EditHikeSheet hike={hike} shared={shared} onClose={() => setOpen(false)} />}
    </>
  );
}
