import unittest
from device_handoff import plan


def request(**kw):
    return {'connected': True, 'context_current': True, 'transcript_confirmed': True,
            'phone_handoff_available': False, 'surface': 'web', 'intent': 'prepare',
            'capabilities': {'durable_host': False, 'notification_adapter': False, 'voice_capture': False}, **kw}


class OptionalChannelsTests(unittest.TestCase):
    def test_web_without_watch_voice_or_push_still_responds(self):
        result = plan(request())
        self.assertEqual(result['decision'], 'respond_in_current_surface')
        self.assertFalse(result['watch_required'])
        self.assertFalse(result['future_followup_supported'])

    def test_phone_without_watch_still_shows_details(self):
        self.assertEqual(plan(request(surface='phone', intent='details'))['decision'], 'respond_in_current_surface')

    def test_unavailable_voice_offers_text(self):
        self.assertEqual(plan(request(input_mode='voice'))['decision'], 'offer_text_input')

    def test_thinking_is_not_turn_completion(self):
        data = request(input_mode='voice', voice_turn='thinking')
        data['capabilities']['voice_capture'] = True
        result = plan(data)
        self.assertEqual(result['decision'], 'continue_listening_proposal')
        self.assertEqual(result['message'], '')

    def test_interrupt_never_claims_actual_stop(self):
        result = plan(request(input_mode='voice', voice_turn='interrupted'))
        self.assertEqual(result['decision'], 'stop_playback_proposal')
        self.assertFalse(result['playback_stopped'])

    def test_pause_works_even_when_voice_unavailable(self):
        result = plan(request(input_mode='voice', intent='pause'))
        self.assertEqual(result['decision'], 'cancel_future_work')

    def test_voice_action_ambiguity_cannot_execute(self):
        data = request(input_mode='voice', intent='external_action', transcript_confirmed=False)
        data['capabilities']['voice_capture'] = True
        self.assertEqual(plan(data)['decision'], 'clarify_action_fragment')

    def test_text_ignores_ambient_turn_state(self):
        self.assertEqual(plan(request(voice_turn='thinking'))['decision'], 'respond_in_current_surface')


if __name__ == '__main__': unittest.main()
