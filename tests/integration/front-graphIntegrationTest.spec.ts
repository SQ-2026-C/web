// @vitest-environment happy-dom

import axios from 'axios'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Matchers, Pact, SpecificationVersion } from '@pact-foundation/pact'
import { DockerComposeEnvironment, Wait } from 'testcontainers'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { graph } from '../../packages/web-client/src/graph'
import type { User } from '../../packages/web-client/src/graph/generated'
import {
  ClientService,
  type ClientServiceOptions
} from '../../packages/web-pkg/src/services/client/client.ts'
import AccountInformation from '../../packages/web-runtime/src/pages/account/accountInformation.vue'
import { defaultComponentMocks, defaultPlugins, mount } from '../../packages/web-test-helpers/src'

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const composeRoot = path.resolve(webRoot, '..', 'opencloud-compose')
const containerPort = 9200

// Use Node's HTTP adapter instead of happy-dom's browser adapter for local API requests.
axios.defaults.adapter = 'http'

type ComposeEnvironment = Awaited<ReturnType<DockerComposeEnvironment['up']>>

const createAuthenticatedGraphClient = (
  serverUrl: string,
  accessToken: string
): ReturnType<typeof graph> => {
  const configStore = mockDeep<ClientServiceOptions['configStore']>()
  Object.defineProperty(configStore, 'serverUrl', { value: serverUrl })
  const authStore = mockDeep<ClientServiceOptions['authStore']>()
  authStore.accessToken = accessToken
  authStore.guestContextReady = false
  const language = mockDeep<ClientServiceOptions['language']>()
  language.current = 'en'

  return new ClientService({ configStore, authStore, language }).graphAuthenticated
}

let composeEnvironment: ComposeEnvironment | undefined
let temporaryDirectory: string | undefined
let graphClient: ReturnType<typeof graph> | undefined
let adminPassword: string

describe('GET /v1.0/me connectivity smoke test', () => {
  beforeEach(
    async () => {
      adminPassword = randomBytes(32).toString('hex')
      const projectName = `oc-smoke-${randomUUID().replaceAll('-', '')}`
      const hostName = `${projectName}.test`
      temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'opencloud-smoke-'))
      const environmentFile = path.join(temporaryDirectory, '.env')
      const composeOverlay = path.join(temporaryDirectory, 'smoketest.yml')
      const environmentValues = {
        OC_DOCKER_IMAGE: 'opencloudeu/opencloud-rolling',
        OC_DOCKER_TAG: '9.2.0',
        OC_CONTAINER_UID_GID: '1000:1000',
        OC_DOMAIN: hostName,
        OC_CONFIG_DIR: 'opencloud-config',
        OC_DATA_DIR: 'opencloud-data',
        OC_APPS_DIR: './config/opencloud/apps',
        INITIAL_ADMIN_PASSWORD: adminPassword,
        IDM_ADMIN_PASSWORD: adminPassword,
        PROXY_ENABLE_BASIC_AUTH: 'true',
        DEMO_USERS: 'false',
        DEFAULT_LANGUAGE: 'en',
        START_ADDITIONAL_SERVICES: '',
        TRAEFIK_PORT_HTTPS: '',
        SMTP_HOST: '',
        SMTP_PORT: '',
        SMTP_USERNAME: '',
        SMTP_PASSWORD: '',
        SMTP_AUTHENTICATION: '',
        SMTP_SENDER: '',
        SMTP_INSECURE: 'false',
        SMTP_TRANSPORT_ENCRYPTION: 'none'
      }

      await writeFile(
        environmentFile,
        Object.entries(environmentValues)
          .map(([key, value]) => `${key}=${value}`)
          .join('\n')
      )
      await writeFile(
        composeOverlay,
        `services:\n  opencloud:\n    ports:\n      - target: ${containerPort}\n        protocol: tcp\n`
      )

      composeEnvironment = await new DockerComposeEnvironment(composeRoot, [
        'docker-compose.yml',
        composeOverlay
      ])
        .withProjectName(projectName)
        .withEnvironmentFile(environmentFile)
        .withWaitStrategy(
          'opencloud-1',
          Wait.forHttp('/graph/v1.0/me', containerPort)
            .withBasicCredentials('admin', adminPassword)
            .withHeaders({ Host: hostName })
            .withStartupTimeout(10 * 60 * 1000)
        )
        .up()

      const openCloudContainer = composeEnvironment.getContainer('opencloud-1')
      const baseUri = `http://${openCloudContainer.getHost()}:${openCloudContainer.getMappedPort(containerPort)}`
      graphClient = graph(
        baseUri,
        axios.create({
          auth: { username: 'admin', password: adminPassword },
          headers: { Host: hostName },
          timeout: 15_000
        })
      )
    },
    10 * 60 * 1000
  )

  afterEach(async () => {
    try {
      if (composeEnvironment) {
        await composeEnvironment.down({ removeVolumes: true })
      }
    } finally {
      composeEnvironment = undefined
      graphClient = undefined
      if (temporaryDirectory) {
        await rm(temporaryDirectory, { recursive: true, force: true })
        temporaryDirectory = undefined
      }
    }
  })

  it('reaches Graph and completes the Settings lookup for the authenticated user', async () => {
    if (!graphClient) {
      throw new Error('Graph client was not initialized')
    }

    const user = await graphClient.users.getMe()

    expect(user.id).toBeTruthy()
    expect(user.preferredLanguage).toBeTruthy()
  })

  it('renders group memberships from the real Graph response', async () => {
    if (!graphClient) {
      throw new Error('Graph client was not initialized')
    }

    const liveGraphClient = graphClient
    const getMe = liveGraphClient.users.getMe.bind(liveGraphClient.users)
    let graphResponse: Awaited<ReturnType<typeof getMe>> | undefined
    const getMeSpy = vi
      .spyOn(liveGraphClient.users, 'getMe')
      .mockImplementation(async (...args) => {
        graphResponse = await getMe(...args)
        return graphResponse
      })

    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.getMe.mockImplementation((...args) =>
      getMeSpy(...args)
    )
    const wrapper = mount(AccountInformation, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            stubActions: false,
            authState: { userContextReady: true },
            userState: {
              user: {
                id: 'current-user',
                displayName: 'Current User',
                onPremisesSamAccountName: 'current-user'
              } satisfies User
            }
          }
        }),
        mocks,
        provide: mocks,
        stubs: { AvatarUpload: true }
      }
    })

    try {
      expect(getMeSpy).toHaveBeenCalledWith({ expand: ['memberOf'] }, expect.anything())
      await vi.waitFor(() => expect(graphResponse).toBeDefined())
      await flushPromises()

      const expectedGroupNames =
        graphResponse?.memberOf
          ?.map((group) => group.displayName)
          .filter((name): name is string => !!name)
          .join(', ') ?? ''

      if (expectedGroupNames) {
        expect(wrapper.find('[data-testid="group-names"]').text()).toBe(expectedGroupNames)
      } else {
        expect(wrapper.find('[data-testid="group-names-empty"]').text()).toBe(
          'You are not part of any group'
        )
      }
    } finally {
      wrapper.unmount()
    }
  })
})

describe('GET /v1.0/me consumer interface', () => {
  let interfaceServer: ReturnType<typeof createServer> | undefined
  let interfaceServerUrl = ''
  let interfaceGraphClient: ReturnType<typeof graph> | undefined
  let requestReceived:
    | {
        method: string
        url: string
        authorization: string | undefined
        accept: string | undefined
      }
    | undefined
  let responseStatus = 200
  let accessToken: string

  beforeEach(async () => {
    requestReceived = undefined
    responseStatus = 200
    accessToken = randomBytes(32).toString('hex')

    interfaceServer = createServer((request, response) => {
      requestReceived = {
        method: request.method ?? '',
        url: request.url ?? '',
        authorization: request.headers.authorization,
        accept: request.headers.accept
      }

      response.writeHead(responseStatus, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          id: 'test-user',
          preferredLanguage: 'en',
          memberOf: []
        })
      )
    })

    await new Promise<void>((resolve, reject) => {
      interfaceServer?.once('error', reject)
      interfaceServer?.listen(0, '127.0.0.1', resolve)
    })

    const address = interfaceServer.address()
    if (!address || typeof address === 'string') {
      throw new Error('Could not determine the local interface-test server port')
    }

    interfaceServerUrl = `http://127.0.0.1:${address.port}`
    interfaceGraphClient = createAuthenticatedGraphClient(interfaceServerUrl, accessToken)
  })

  afterEach(async () => {
    if (interfaceServer?.listening) {
      await new Promise<void>((resolve, reject) => {
        interfaceServer?.close((error) => {
          if (error) {
            reject(error)
          } else {
            resolve()
          }
        })
      })
    }
    interfaceServer = undefined
    interfaceGraphClient = undefined
  })

  it('sends an authenticated GET with the requested memberOf expansion', async () => {
    if (!interfaceGraphClient) {
      throw new Error('Graph client was not initialized')
    }

    const user = await interfaceGraphClient.users.getMe({ expand: ['memberOf'] })

    expect(user).toMatchObject({
      id: 'test-user',
      preferredLanguage: 'en',
      memberOf: []
    })
    expect(requestReceived).toBeDefined()
    expect(requestReceived?.method).toBe('GET')
    expect(requestReceived?.authorization).toBe(`Bearer ${accessToken}`)
    expect(requestReceived?.accept).toContain('application/json')

    const requestUrl = new URL(requestReceived?.url ?? '', interfaceServerUrl)
    expect(requestUrl.pathname).toBe('/graph/v1.0/me')
    expect(requestUrl.searchParams.get('$expand')).toBe('memberOf')
  })

  it('does not send an expansion when the consumer only needs the current user', async () => {
    if (!interfaceGraphClient) {
      throw new Error('Graph client was not initialized')
    }

    await interfaceGraphClient.users.getMe({})

    const requestUrl = new URL(requestReceived?.url ?? '', interfaceServerUrl)
    expect(requestUrl.pathname).toBe('/graph/v1.0/me')
    expect(requestUrl.searchParams.has('$expand')).toBe(false)
  })

  it.each([400, 404])('propagates an HTTP %i response to the consumer', async (status) => {
    if (!interfaceGraphClient) {
      throw new Error('Graph client was not initialized')
    }

    responseStatus = status

    await expect(interfaceGraphClient.users.getMe()).rejects.toMatchObject({
      response: { status }
    })
  })

  describe('GET /v1.0/me consumer contract', () => {
    const pact = new Pact({
      consumer: 'OpenCloud Web',
      provider: 'OpenCloud Graph',
      dir: path.resolve(webRoot, 'pacts'),
      spec: SpecificationVersion.SPECIFICATION_VERSION_V4,
      logLevel: 'warn'
    })

    it('contracts an authenticated request that expands memberOf', async () => {
      await pact
        .addInteraction()
        .given('an authenticated user exists with no group memberships')
        .uponReceiving('a request for the current user with memberOf expanded')
        .withRequest('GET', '/graph/v1.0/me', (builder) => {
          builder.headers({
            Authorization: Matchers.regex('^Bearer .+$', 'Bearer pact-test-token'),
            Accept: Matchers.regex('application/json.*', 'application/json')
          })
          builder.query({ $expand: 'memberOf' })
        })
        .willRespondWith(200, (builder) => {
          builder.headers({ 'Content-Type': 'application/json' })
          builder.jsonBody({
            id: Matchers.like('pact-user'),
            preferredLanguage: Matchers.like('en'),
            memberOf: Matchers.eachLike({ displayName: Matchers.like('Team C') }, 0)
          })
        })
        .executeTest(async (mockServer) => {
          const client = createAuthenticatedGraphClient(mockServer.url, 'pact-test-token')
          const user = await client.users.getMe({ expand: ['memberOf'] })

          expect(user).toMatchObject({
            id: 'pact-user',
            preferredLanguage: 'en',
            memberOf: []
          })
        })
    })

    describe('GET /v1.0/me consumer data integrity', () => {
      const mountWithGraphResponse = async (responseBody: unknown) => {
        const mocks = defaultComponentMocks()
        mocks.$clientService.graphAuthenticated.users.getMe.mockResolvedValue(
          JSON.parse(JSON.stringify(responseBody))
        )

        const wrapper = mount(AccountInformation, {
          global: {
            plugins: defaultPlugins({
              piniaOptions: {
                stubActions: false,
                authState: { userContextReady: true },
                userState: {
                  user: {
                    id: 'current-user',
                    displayName: 'Current User',
                    onPremisesSamAccountName: 'current-user'
                  } satisfies User
                }
              }
            }),
            mocks,
            provide: mocks,
            stubs: { AvatarUpload: true }
          }
        })

        await flushPromises()
        return { mocks, wrapper }
      }

      it('treats a null memberOf value as an empty list', async () => {
        const { wrapper } = await mountWithGraphResponse({
          id: 'current-user',
          displayName: 'Current User',
          onPremisesSamAccountName: 'current-user',
          preferredLanguage: 'es',
          memberOf: null
        })

        expect(wrapper.find('[data-testid="group-names-empty"]').text()).toBe(
          'You are not part of any group'
        )
      })
    })

    it('contracts the not-found response for an authenticated current-user request', async () => {
      await pact
        .addInteraction()
        .given('the authenticated user is not present in the identity backend')
        .uponReceiving('a request for a current user that does not exist')
        .withRequest('GET', '/graph/v1.0/me', (builder) => {
          builder.headers({
            Authorization: Matchers.regex('^Bearer .+$', 'Bearer pact-test-token'),
            Accept: Matchers.regex('application/json.*', 'application/json')
          })
        })
        .willRespondWith(404)
        .executeTest(async (mockServer) => {
          const client = createAuthenticatedGraphClient(mockServer.url, 'pact-test-token')

          await expect(client.users.getMe()).rejects.toMatchObject({
            response: { status: 404 }
          })
        })
    })
  })
})
