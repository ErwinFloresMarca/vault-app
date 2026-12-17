<template>
  <UModal
    v-model:open="open"
    :title="item ? `Archivos de impresión · ${item.name}` : 'Archivos de impresión'"
    description="Sube el archivo (STL, 3MF, OBJ, STEP o ZIP, máx. 50 MB) o pega el enlace del modelo. Solo los administradores pueden verlos."
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <!-- Subir -->
        <label
          class="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition"
          :class="dragging ? 'border-primary bg-primary/10' : 'border-default hover:border-accented'"
          @dragover.prevent="dragging = true"
          @dragleave.prevent="dragging = false"
          @drop.prevent="onDrop"
        >
          <UIcon name="i-lucide-file-up" class="size-7 text-primary" />
          <span class="text-sm font-semibold">Arrastra aquí tus archivos o haz clic para elegirlos</span>
          <span class="text-xs text-muted">Puedes subir varios a la vez (por ejemplo, una pieza en partes).</span>
          <input
            ref="inputRef"
            type="file"
            multiple
            :accept="ACCEPT"
            class="sr-only"
            :disabled="uploading"
            @change="onPick"
          >
        </label>

        <!-- O enlace de origen -->
        <form class="flex flex-col gap-2" @submit.prevent="addLink">
          <span class="text-xs font-semibold text-muted">O pega el enlace del modelo (MakerWorld, Printables, Thingiverse, Drive…)</span>
          <!-- type="text" + inputmode="url": acepta enlaces sin https:// (el servidor lo completa) -->
          <UInput
            v-model="linkUrl"
            type="text"
            inputmode="url"
            autocomplete="off"
            placeholder="https://makerworld.com/es/models/…"
            icon="i-lucide-link"
            class="w-full"
            aria-label="Enlace del modelo"
          />
          <div class="flex flex-wrap gap-2">
            <UInput v-model="linkName" placeholder="Nombre (opcional)" class="min-w-0 flex-1" aria-label="Nombre del enlace" />
            <UButton type="submit" icon="i-lucide-plus" color="neutral" variant="outline" :loading="addingLink" :disabled="!linkUrl.trim()">
              Agregar enlace
            </UButton>
          </div>
        </form>

        <div v-if="uploading" class="flex flex-col gap-1">
          <div class="flex justify-between text-xs">
            <span class="truncate">Subiendo {{ uploadingName }}…</span>
            <span class="tabular-nums">{{ progress }}%</span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-elevated">
            <div class="h-full rounded-full bg-primary transition-all" :style="{ width: `${progress}%` }" />
          </div>
        </div>

        <!-- Lista -->
        <div v-if="pending" class="flex items-center gap-2 text-sm text-muted">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" /> Cargando archivos…
        </div>
        <p v-else-if="!files.length" class="rounded-lg bg-elevated p-3 text-center text-sm text-muted">
          Este item todavía no tiene archivos ni enlaces.
        </p>
        <ul v-else class="flex flex-col gap-2">
          <li
            v-for="f in files"
            :key="f.id"
            class="flex items-center gap-3 rounded-lg border border-default p-2"
          >
            <UIcon :name="f.kind === 'link' ? 'i-lucide-link' : 'i-lucide-file-box'" class="size-6 shrink-0 text-primary" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold" :title="f.kind === 'link' ? f.href : f.name">{{ f.name }}</p>
              <p class="truncate text-xs text-muted">
                {{ f.kind === 'link' ? hostOf(f.href) : formatSize(f.size ?? 0) }} · {{ dateFmt(f.createdAt) }}
              </p>
            </div>
            <UButton
              v-if="f.kind === 'link'"
              :href="f.href"
              target="_blank"
              rel="noopener noreferrer"
              external
              icon="i-lucide-external-link"
              color="neutral"
              variant="outline"
              size="sm"
              :aria-label="`Abrir ${f.name}`"
            >
              Abrir
            </UButton>
            <UButton
              v-else
              :href="f.href"
              download
              external
              icon="i-lucide-download"
              color="neutral"
              variant="outline"
              size="sm"
              :aria-label="`Descargar ${f.name}`"
            >
              Descargar
            </UButton>
            <template v-if="confirmingId === f.id">
              <UButton color="error" size="sm" :loading="deletingId === f.id" @click="removeFile(f)">Borrar</UButton>
              <UButton color="neutral" variant="ghost" size="sm" @click="cancelDelete">Cancelar</UButton>
            </template>
            <UButton
              v-else
              icon="i-lucide-trash-2"
              color="error"
              variant="ghost"
              size="sm"
              :aria-label="`Borrar ${f.name}`"
              @click="askDelete(f.id)"
            />
          </li>
        </ul>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import type { PrintFileDto } from '~/types'
import { formatFileSize } from '~/utils/fileSize'

const props = defineProps<{ item: { id: string; name: string } | null }>()
const emit = defineEmits<{ changed: [count: number] }>()
const open = defineModel<boolean>('open', { default: false })

const ACCEPT = '.stl,.3mf,.obj,.step,.stp,.zip'
const MAX_SIZE = 50 * 1024 * 1024

const toast = useToast()
const files = ref<PrintFileDto[]>([])
const pending = ref(false)
const uploading = ref(false)
const uploadingName = ref('')
const progress = ref(0)
const deletingId = ref<string | null>(null)
const confirmingId = ref<string | null>(null)
function askDelete(id: string) { confirmingId.value = id }
function cancelDelete() { confirmingId.value = null }
const dragging = ref(false)
const linkUrl = ref('')
const linkName = ref('')
const addingLink = ref(false)

const hostOf = (href: string) => {
  try { return new URL(href).hostname.replace(/^www\./, '') } catch { return href }
}
const inputRef = ref<HTMLInputElement | null>(null)

const formatSize = formatFileSize
const dateFmt = (iso: string) =>
  new Date(iso).toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' })

async function load() {
  if (!props.item) return
  pending.value = true
  try {
    const res = await $fetch<{ data: PrintFileDto[] }>(`/api/admin/items/${props.item.id}/print-files`)
    files.value = res.data
  } catch (err: unknown) {
    toast.add({ title: 'No se pudieron cargar los archivos', description: errorMessage(err), color: 'error' })
  } finally {
    pending.value = false
  }
}

watch(() => [open.value, props.item?.id], ([isOpen]) => {
  confirmingId.value = null
  if (isOpen) load()
  else files.value = []
}, { immediate: true })

function errorMessage(err: unknown): string {
  const e = err as { data?: { statusMessage?: string; message?: string }; statusMessage?: string; message?: string }
  return e?.data?.statusMessage || e?.data?.message || e?.statusMessage || e?.message || 'Error desconocido'
}

/** Sube un archivo con barra de progreso (fetch no expone el progreso de subida). */
function uploadOne(file: File): Promise<PrintFileDto[]> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/admin/items/${props.item!.id}/print-files`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress.value = Math.round((e.loaded / e.total) * 100)
    }
    xhr.onload = () => {
      let body: { data?: PrintFileDto[]; statusMessage?: string; message?: string } = {}
      try { body = JSON.parse(xhr.responseText) } catch { /* respuesta no JSON (p. ej. nginx 413) */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body.data ?? [])
      if (xhr.status === 413) return reject(new Error('El archivo es demasiado grande para el servidor'))
      reject(new Error(body.statusMessage || body.message || `Error ${xhr.status}`))
    }
    xhr.onerror = () => reject(new Error('Se cortó la conexión'))
    const form = new FormData()
    form.append('file', file, file.name)
    xhr.send(form)
  })
}

async function uploadFiles(list: File[]) {
  if (!props.item || !list.length) return
  uploading.value = true
  let ok = 0
  for (const file of list) {
    const ext = file.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? ''
    if (!ACCEPT.split(',').includes(ext)) {
      toast.add({ title: `${file.name}: formato no permitido`, description: 'Usa STL, 3MF, OBJ, STEP o ZIP.', color: 'error' })
      continue
    }
    if (file.size > MAX_SIZE) {
      toast.add({ title: `${file.name}: supera 50 MB`, description: 'Comprímelo en .zip o divídelo en partes.', color: 'error' })
      continue
    }
    uploadingName.value = file.name
    progress.value = 0
    try {
      const created = await uploadOne(file)
      files.value = [...files.value, ...created]
      ok++
    } catch (err: unknown) {
      toast.add({ title: `No se pudo subir ${file.name}`, description: errorMessage(err), color: 'error' })
    }
  }
  uploading.value = false
  if (inputRef.value) inputRef.value.value = ''
  if (ok) {
    toast.add({ title: ok === 1 ? 'Archivo subido' : `${ok} archivos subidos`, icon: 'i-lucide-check', color: 'success' })
    emit('changed', files.value.length)
  }
}

function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  uploadFiles(Array.from(input.files ?? []))
}

function onDrop(e: DragEvent) {
  dragging.value = false
  if (uploading.value) return
  uploadFiles(Array.from(e.dataTransfer?.files ?? []))
}

async function addLink() {
  if (!props.item || !linkUrl.value.trim()) return
  addingLink.value = true
  try {
    const res = await $fetch<{ data: PrintFileDto }>(`/api/admin/items/${props.item.id}/print-links`, {
      method: 'POST',
      body: { url: linkUrl.value.trim(), name: linkName.value.trim() || undefined },
    })
    files.value = [...files.value, res.data]
    linkUrl.value = ''
    linkName.value = ''
    emit('changed', files.value.length)
    toast.add({ title: 'Enlace agregado', icon: 'i-lucide-check', color: 'success' })
  } catch (err: unknown) {
    toast.add({ title: 'No se pudo agregar el enlace', description: errorMessage(err), color: 'error' })
  } finally {
    addingLink.value = false
  }
}

async function removeFile(f: PrintFileDto) {
  deletingId.value = f.id
  try {
    await $fetch(`/api/admin/print-files/${f.id}`, { method: 'DELETE' })
    files.value = files.value.filter((x) => x.id !== f.id)
    emit('changed', files.value.length)
    toast.add({ title: f.kind === 'link' ? 'Enlace quitado' : 'Archivo borrado', description: f.name, color: 'success' })
  } catch (err: unknown) {
    toast.add({ title: 'No se pudo borrar', description: errorMessage(err), color: 'error' })
  } finally {
    deletingId.value = null
    confirmingId.value = null
  }
}
</script>
