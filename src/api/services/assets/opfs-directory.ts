const directories = new Map<string, Promise<FileSystemDirectoryHandle>>()
const MAX_DIRECTORIES = 32

export const resolveDirectory = async (path: string, create = false) => {
  let dir = await navigator.storage.getDirectory()
  // 保留既有缓存目录结构（资源域名和完整路径）。
  const segments = path
    .replace(/^[a-z]+:\/\//i, '')
    .split('/')
    .filter(Boolean)
  for (const name of segments) {
    dir = await dir.getDirectoryHandle(name, { create })
  }
  return dir
}

export const forgetDirectory = (path: string) => directories.delete(path)

export const openDir = (path: string) => {
  let directory = directories.get(path)
  if (directory) {
    directories.delete(path)
  } else {
    directory = resolveDirectory(path, true).catch((error: unknown) => {
      if (directories.get(path) === directory) directories.delete(path)
      throw error
    })
    if (directories.size >= MAX_DIRECTORIES) directories.delete(directories.keys().next().value!)
  }
  directories.set(path, directory)
  return directory
}
