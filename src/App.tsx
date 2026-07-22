import { Toaster } from "sonner"

import { Editor } from "@/components/editor/editor"

export default function App() {
  return (
    <>
      <Editor />
      <Toaster theme="light" position="bottom-right" richColors closeButton />
    </>
  )
}
