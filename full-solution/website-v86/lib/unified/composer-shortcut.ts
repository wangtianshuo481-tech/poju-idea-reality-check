type ComposerKey = {
 key: string;
 ctrlKey: boolean;
 metaKey: boolean;
 shiftKey: boolean;
 altKey: boolean;
 repeat?: boolean;
 defaultPrevented?: boolean;
 isComposing?: boolean;
 keyCode?: number;
 nativeEvent?: { isComposing?: boolean; keyCode?: number };
};

/** Leave plain Enter and active IME candidate selection to the text field. */
export function shouldSubmitComposer(event: ComposerKey): boolean {
 return event.key === 'Enter' && (event.ctrlKey || event.metaKey)
  && !event.shiftKey && !event.altKey && !event.repeat && !event.defaultPrevented
  && !event.isComposing && !event.nativeEvent?.isComposing
  && event.keyCode !== 229 && event.nativeEvent?.keyCode !== 229;
}
