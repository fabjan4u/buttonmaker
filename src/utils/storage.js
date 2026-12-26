import { get, set, del } from 'idb-keyval';

const STORAGE_KEY = 'buttonMakerWorkspace_v1';

function loadImageElement(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn('Kon opgeslagen afbeelding niet laden');
      resolve(null);
    };
    img.src = src;
  });
}

function serializeUploadedImages(images) {
  if (!Array.isArray(images)) return [];
  return images.map(({ id, name, url }) => ({
    id,
    name,
    dataUrl: url
  }));
}

async function deserializeUploadedImages(images) {
  if (!Array.isArray(images)) return [];
  const results = await Promise.all(
    images.map(async (item) => {
      const imgElement = await loadImageElement(item.dataUrl);
      if (!imgElement) return null;
      return {
        id: item.id,
        name: item.name,
        url: item.dataUrl,
        imgElement
      };
    })
  );
  return results.filter(Boolean);
}

function serializeBadges(badges) {
  if (!Array.isArray(badges)) return [];
  return badges.map((badge) => {
    if (!badge) return null;
    const { image, ...rest } = badge;
    return {
      ...rest,
      imageDataUrl: image?.src || null
    };
  });
}

async function deserializeBadges(badges) {
  if (!Array.isArray(badges)) return [];
  return Promise.all(
    badges.map(async (badge) => {
      if (!badge) return null;
      const { imageDataUrl, ...rest } = badge;
      const img = imageDataUrl ? await loadImageElement(imageDataUrl) : null;
      return {
        ...rest,
        image: img
      };
    })
  );
}

export async function saveWorkspaceState({ uploadedImages, badges, template, paper }) {
  try {
    const serializedState = {
      uploadedImages: serializeUploadedImages(uploadedImages),
      badges: serializeBadges(badges),
      templateId: template?.id || null,
      customTemplate: template?.id === 'custom' ? template : null,
      paperId: paper?.id || null
    };
    await set(STORAGE_KEY, serializedState);
  } catch (error) {
    console.warn('IndexedDB opslag overgeslagen:', error);
  }
}

export async function loadWorkspaceState() {
  try {
    const savedState = await get(STORAGE_KEY);
    if (!savedState) return {};

    const [uploadedImages, badges] = await Promise.all([
      deserializeUploadedImages(savedState.uploadedImages),
      deserializeBadges(savedState.badges)
    ]);

    return {
      uploadedImages,
      badges,
      templateId: savedState.templateId,
      customTemplate: savedState.customTemplate,
      paperId: savedState.paperId
    };
  } catch (error) {
    console.warn('IndexedDB laden mislukt:', error);
    return {};
  }
}

export async function clearWorkspaceState() {
  try {
    await del(STORAGE_KEY);
  } catch (error) {
    console.warn('IndexedDB wissen mislukt:', error);
  }
}
