import asyncio
from asgiref.sync import sync_to_async
from django.test import RequestFactory, SimpleTestCase
from .audit_context import bind_audit_request, current_audit_request


class AuditRequestContextTests(SimpleTestCase):
    def test_nested_contexts_restore_the_parent_even_after_an_exception(self):
        first = RequestFactory().post('/first/')
        second = RequestFactory().post('/second/')
        self.assertIsNone(current_audit_request())
        with bind_audit_request(first) as parent:
            with self.assertRaises(RuntimeError):
                with bind_audit_request(second) as child:
                    self.assertIs(current_audit_request(), child)
                    raise RuntimeError('test failure')
            self.assertIs(current_audit_request(), parent)
        self.assertIsNone(current_audit_request())

    def test_parallel_async_requests_and_sync_bridges_do_not_share_context(self):
        async def run():
            ready = [asyncio.Event(), asyncio.Event()]

            async def visit(index):
                request = RequestFactory().post(f'/request-{index}/')
                with bind_audit_request(request) as context:
                    context.activity_ids.append(index)
                    ready[index].set()
                    await ready[1-index].wait()
                    observed = await sync_to_async(current_audit_request, thread_sensitive=False)()
                    self.assertIs(observed, context)
                    self.assertEqual(observed.request.path, request.path)
                    self.assertEqual(observed.activity_ids, [index])
                self.assertIsNone(current_audit_request())

            await asyncio.wait_for(asyncio.gather(visit(0), visit(1)), timeout=5)
        asyncio.run(run())
        self.assertIsNone(current_audit_request())

    def test_detached_task_cannot_reuse_context_after_the_request_finishes(self):
        async def run():
            finished = asyncio.Event()
            async def later():
                await finished.wait()
                self.assertIsNone(current_audit_request())
            with bind_audit_request(RequestFactory().post('/finished/')):
                task = asyncio.create_task(later())
                await asyncio.sleep(0)
            finished.set()
            await asyncio.wait_for(task, timeout=5)
        asyncio.run(run())
